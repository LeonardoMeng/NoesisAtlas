import { isEvidenceRecord, type EvidenceRecord } from "./evidence";
import type { Vault } from "./vault";

const DEVICES_DIR = ".noesis/users/me/devices";

/** The evidence of every device, each record once. */
export async function loadAllEvidence(vault: Vault): Promise<EvidenceRecord[]> {
  const byId = new Map<string, EvidenceRecord>();
  for (const { name, kind } of await vault.list(DEVICES_DIR)) {
    if (kind !== "directory") {
      continue;
    }
    for (const record of await new EvidenceLog(vault, name).load()) {
      byId.set(record.id, record);
    }
  }
  return [...byId.values()];
}

/**
 * Append-only evidence of one device, backed by the Vault port.
 *
 * Path: .noesis/users/me/devices/<device-id>/evidence.jsonl
 */
export class EvidenceLog {
  readonly path: string;
  private readonly vault: Vault;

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

  async load(): Promise<EvidenceRecord[]> {
    const file = await this.vault.read(this.path);
    if (!file) {
      return [];
    }

    const records: EvidenceRecord[] = [];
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
      if (!isEvidenceRecord(value)) {
        throw new Error(`Invalid evidence shape at ${this.path}:${index + 1}`);
      }
      records.push(value);
    }
    return records;
  }

  async append(record: EvidenceRecord): Promise<void> {
    const file = await this.vault.read(this.path);
    const existing = file ? new TextDecoder().decode(file.bytes) : "";
    const prefix =
      existing.length > 0 && !existing.endsWith("\n")
        ? `${existing}\n`
        : existing;

    await this.vault.write(
      this.path,
      new TextEncoder().encode(`${prefix}${JSON.stringify(record)}\n`),
      file?.revision,
    );
  }
}
