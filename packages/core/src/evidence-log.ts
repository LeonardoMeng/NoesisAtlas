import { isEvidenceRecord, type EvidenceRecord } from "./evidence";
import {
  effectiveEvidence,
  findRetractError,
  isRetraction,
  type EvidenceHistory,
  type RetractArgs,
  type Retraction,
} from "./retraction";
import type { Vault } from "./vault";

const DEVICES_DIR = ".noesis/users/me/devices";

/** The evidence that counts, from every device: without what was retracted. */
export async function loadAllEvidence(vault: Vault): Promise<EvidenceRecord[]> {
  return effectiveEvidence(await loadEvidenceHistory(vault));
}

/** Everything every device recorded, each entry once. */
export async function loadEvidenceHistory(
  vault: Vault,
): Promise<EvidenceHistory> {
  const records = new Map<string, EvidenceRecord>();
  const retractions = new Map<string, Retraction>();
  for (const { name, kind } of await vault.list(DEVICES_DIR)) {
    if (kind !== "directory") {
      continue;
    }
    const history = await new EvidenceLog(vault, name).loadHistory();
    for (const record of history.records) {
      records.set(record.id, record);
    }
    for (const retraction of history.retractions) {
      retractions.set(retraction.id, retraction);
    }
  }
  return {
    records: [...records.values()],
    retractions: [...retractions.values()],
  };
}

/**
 * Take back a record, only its misconception, or an earlier retraction.
 * `log` is this device's; the target may come from any device.
 */
export async function retractEvidence(
  vault: Vault,
  log: EvidenceLog,
  { target, scope, note }: RetractArgs,
): Promise<Retraction> {
  const error = findRetractError(
    { target, scope },
    await loadEvidenceHistory(vault),
  );
  if (error !== undefined) {
    throw new Error(`Cannot retract: ${error}`);
  }
  const text = note?.trim();
  const retraction: Retraction = {
    type: "retraction",
    schemaVersion: 1,
    id: `rt_${crypto.randomUUID()}`,
    at: new Date().toISOString(),
    target,
    scope,
    ...(text ? { note: text } : {}),
  };
  await log.append(retraction);
  return retraction;
}

/**
 * Append-only evidence of one device, backed by the Vault port.
 *
 * Path: .noesis/users/me/devices/<device-id>/evidence.jsonl
 */
export class EvidenceLog {
  readonly path: string;
  private readonly vault: Vault;
  private lastAppend: Promise<void> = Promise.resolve();

  constructor(vault: Vault, deviceId: string) {
    if (
      !/^[A-Za-z0-9._-]+$/.test(deviceId) ||
      deviceId === "." ||
      deviceId === ".."
    ) {
      throw new Error(`Invalid device id: ${deviceId}`);
    }
    this.vault = vault;
    this.path = `${DEVICES_DIR}/${deviceId}/evidence.jsonl`;
  }

  /** Every record of this device, also the retracted ones. */
  async load(): Promise<EvidenceRecord[]> {
    return (await this.loadHistory()).records;
  }

  async loadHistory(): Promise<EvidenceHistory> {
    const records: EvidenceRecord[] = [];
    const retractions: Retraction[] = [];
    const file = await this.vault.read(this.path);
    if (!file) {
      return { records, retractions };
    }

    const lines = new TextDecoder().decode(file.bytes).split("\n");
    for (const [index, line] of lines.entries()) {
      if (line.trim() === "") {
        continue;
      }
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        throw new Error(`Invalid evidence JSON at ${this.path}:${index + 1}`);
      }
      if (isRetraction(value)) {
        retractions.push(value);
      } else if (isEvidenceRecord(value)) {
        records.push(value);
      } else {
        throw new Error(`Invalid evidence shape at ${this.path}:${index + 1}`);
      }
    }
    return { records, retractions };
  }

  /** One at a time: the tutor may record while the learner retracts. */
  append(entry: EvidenceRecord | Retraction): Promise<void> {
    const result = this.lastAppend.then(() => this.write(entry));
    this.lastAppend = result.catch(() => {});
    return result;
  }

  private async write(entry: EvidenceRecord | Retraction): Promise<void> {
    const file = await this.vault.read(this.path);
    const existing = file ? new TextDecoder().decode(file.bytes) : "";
    const prefix =
      existing.length > 0 && !existing.endsWith("\n")
        ? `${existing}\n`
        : existing;

    await this.vault.write(
      this.path,
      new TextEncoder().encode(`${prefix}${JSON.stringify(entry)}\n`),
      file?.revision,
    );
  }
}
