import fs from "fs";
import { XesEvent, XesLog, XesTrace } from "@/types/domain";

declare global {
  var XesImporter: {
    apply: (xmlString: string) => Pm4jLog;
  };
}

type Pm4jAttribute = {
  value: string | number | boolean | Date | null;
  [key: string]: unknown;
};

type Pm4jEvent = {
  attributes: Record<string, Pm4jAttribute>;
};

type Pm4jTrace = {
  attributes: Record<string, Pm4jAttribute>;
  events: Pm4jEvent[];
};

type Pm4jLog = {
  attributes?: Record<string, Pm4jAttribute>;
  traces?: Pm4jTrace | Pm4jTrace[];
};

const UPLOADS_DIR = process.env.UPLOADS_DIR || "/tmp/uploads";
const EMPTY_ATTRS: Record<string, unknown> = Object.freeze({});
const MAX_PM4JS_FALLBACK_BYTES = 100 * 1024 * 1024; // 100MB safety guard against V8 string limit

function decodeXmlEntities(val: string): string {
  if (!val.includes("&")) return val;
  return val
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractAttrValue(tag: string): string | null {
  const idx = tag.indexOf('value="');
  if (idx !== -1) {
    const start = idx + 7;
    const end = tag.indexOf('"', start);
    if (end !== -1) {
      return decodeXmlEntities(tag.slice(start, end));
    }
  }
  const singleIdx = tag.indexOf("value='");
  if (singleIdx !== -1) {
    const start = singleIdx + 7;
    const end = tag.indexOf("'", start);
    if (end !== -1) {
      return decodeXmlEntities(tag.slice(start, end));
    }
  }
  return null;
}

function hasKey(tag: string, key: string): boolean {
  return tag.includes(`key="${key}"`) || tag.includes(`key='${key}'`);
}

async function ensurePm4jsImporter() {
  if (globalThis.XesImporter) return;

  try {
    await import("pm4js/init.js");
  } catch {
    try {
      const pm = await import("pm4js");
      const candidate = (pm as any).XesImporter || (pm as any).default?.XesImporter;
      if (candidate) {
        (globalThis as any).XesImporter = candidate;
      }
    } catch {
      // ignore
    }
  }
}

async function parseXesFileWithPm4js(fileName: string): Promise<XesLog> {
  const filePath = `${UPLOADS_DIR}/${fileName}`;
  const xml = await fs.promises.readFile(filePath, "utf-8");
  await ensurePm4jsImporter();
  const eventLog = globalThis.XesImporter.apply(xml) as Pm4jLog;
  const traces = Array.isArray(eventLog.traces)
    ? eventLog.traces
    : eventLog.traces
    ? [eventLog.traces]
    : [];

  return {
    name: eventLog.attributes?.name?.value?.toString() || fileName,
    traces: traces.map((trace: Pm4jTrace) => ({
      caseId:
        trace.attributes?.["concept:name"]?.value?.toString() ||
        trace.attributes?.id?.value?.toString() ||
        "unknown",
      events: Array.isArray(trace.events)
        ? trace.events.map(parseEvent)
        : trace.events
        ? [parseEvent(trace.events)]
        : [],
    })),
  };
}

/**
 * Chunked streaming XES parser that scans individual `<...>` XML tags directly from
 * 128 KB stream buffers. Handles both multi-line formatted XES files and single-line
 * minified 700MB+ XES files (e.g., BPI Challenge 2019) without exceeding V8 string limits.
 */
export async function parseXesFile(fileName: string): Promise<XesLog> {
  const filePath = `${UPLOADS_DIR}/${fileName}`;

  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${fileName}`);
  }

  const fileSize = fs.statSync(filePath).size;

  try {
    const fileStream = fs.createReadStream(filePath, {
      encoding: "utf-8",
      highWaterMark: 128 * 1024,
    });

    let logName = fileName;
    const traces: XesTrace[] = [];

    let currentTrace: XesTrace | null = null;
    let currentEvent: XesEvent | null = null;
    let inLogHeader = true;
    let inGlobal = false;
    let carry = "";

    const processTag = (tag: string) => {
      // Skip XML comments, declarations, and closing attribute tags like </string>
      if (tag.length < 3 || tag[1] === "?" || tag[1] === "!") return;

      // Track <global ...> ... </global> blocks so default attribute declarations are ignored
      if (tag.startsWith("<global") && (tag[7] === " " || tag[7] === ">")) {
        if (!tag.endsWith("/>")) {
          inGlobal = true;
        }
        return;
      }
      if (tag.startsWith("</global")) {
        inGlobal = false;
        return;
      }
      if (inGlobal) return;

      // 1. Start / End Event (checked first because events are the most frequent tags)
      if (currentTrace) {
        if (currentEvent) {
          if (tag.startsWith("</event")) {
            if (currentEvent.activity) {
              currentTrace.events.push(currentEvent);
            }
            currentEvent = null;
            return;
          }
          if (hasKey(tag, "concept:name")) {
            const val = extractAttrValue(tag);
            if (val !== null) currentEvent.activity = val;
          } else if (hasKey(tag, "org:resource")) {
            const val = extractAttrValue(tag);
            if (val !== null) currentEvent.resource = val;
          } else if (hasKey(tag, "time:timestamp")) {
            const val = extractAttrValue(tag);
            if (val !== null) {
              const d = new Date(val);
              if (!Number.isNaN(d.getTime())) {
                currentEvent.timestamp = d;
              }
            }
          }
          return;
        }

        if (tag.startsWith("<event") && (tag[6] === ">" || tag[6] === " " || tag[6] === "/")) {
          if (!tag.endsWith("/>")) {
            currentEvent = {
              activity: "",
              resource: undefined,
              timestamp: new Date(0),
              attributes: EMPTY_ATTRS,
            };
          }
          return;
        }

        if (tag.startsWith("</trace")) {
          traces.push(currentTrace);
          currentTrace = null;
          return;
        }

        // Trace-level case ID
        if (currentTrace.caseId === "unknown" && (hasKey(tag, "concept:name") || hasKey(tag, "id"))) {
          const val = extractAttrValue(tag);
          if (val !== null) {
            currentTrace.caseId = val;
          }
        }
        return;
      }

      // 2. Start Trace
      if (tag.startsWith("<trace") && (tag[6] === ">" || tag[6] === " " || tag[6] === "/")) {
        inLogHeader = false;
        if (!tag.endsWith("/>")) {
          currentTrace = {
            caseId: "unknown",
            events: [],
          };
        }
        return;
      }

      // 3. Log-level name (outside <global> and before first <trace>)
      if (inLogHeader && hasKey(tag, "concept:name")) {
        const val = extractAttrValue(tag);
        if (val !== null) {
          logName = val;
          inLogHeader = false;
        }
      }
    };

    for await (const chunk of fileStream) {
      const buf = carry ? carry + (chunk as string) : (chunk as string);
      let cursor = 0;
      const len = buf.length;

      while (cursor < len) {
        const lt = buf.indexOf("<", cursor);
        if (lt === -1) {
          cursor = len;
          break;
        }
        const gt = buf.indexOf(">", lt + 1);
        if (gt === -1) {
          // Incomplete tag at end of chunk: carry over to next chunk
          cursor = lt;
          break;
        }
        processTag(buf.slice(lt, gt + 1));
        cursor = gt + 1;
      }

      carry = cursor < len ? buf.slice(cursor) : "";
    }

    if (traces.length > 0) {
      return {
        name: logName,
        traces,
      };
    }
  } catch (err) {
    console.warn("Fast chunked streaming parser encountered error:", err);
    if (fileSize > MAX_PM4JS_FALLBACK_BYTES) {
      throw new Error(
        `Failed to stream-parse large XES file (${Math.round(fileSize / (1024 * 1024))}MB): ${
          (err as any)?.message || String(err)
        }`
      );
    }
  }

  if (fileSize > MAX_PM4JS_FALLBACK_BYTES) {
    throw new Error("No valid XES <trace> elements found in large uploaded file.");
  }

  // Fallback to PM4JS DOM parser for small non-standard files
  return parseXesFileWithPm4js(fileName);
}

function parseEvent(event: Pm4jEvent): XesEvent {
  const timestampValue = event.attributes?.["time:timestamp"]?.value;

  return {
    activity: event.attributes?.["concept:name"]?.value?.toString() || "",
    resource: event.attributes?.["org:resource"]?.value?.toString() || undefined,
    timestamp: timestampValue ? new Date(String(timestampValue)) : new Date(),
    attributes: event.attributes,
  };
}
