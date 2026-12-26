import {
  DevicePluginMapRule,
  MidiPluginEntry,
  MidiPortDevice,
  PluginBundleExport,
  PluginCategory,
  PluginCcParam,
  PluginFormat,
} from '../types/midi';

export const PLUGIN_FORMAT_OPTIONS: { id: PluginFormat; label: string }[] = [
  { id: 'VST3', label: 'VST3' },
  { id: 'AU', label: 'AU / Component' },
  { id: 'CLAP', label: 'CLAP' },
  { id: 'LV2', label: 'LV2' },
  { id: 'FXP', label: 'FXP / Preset' },
  { id: 'SYX', label: 'SysEx (.syx)' },
  { id: 'MIDIMAP', label: 'MIDI Map' },
  { id: 'HARDWARE', label: 'Hardware Patch' },
  { id: 'OTHER', label: 'Other' },
];

export const PLUGIN_CATEGORY_OPTIONS: { id: PluginCategory; label: string }[] = [
  { id: 'instrument', label: 'Instrument / Synth' },
  { id: 'fmPatch', label: 'FM / Internal Patch' },
  { id: 'drums', label: 'Drums / Sampler' },
  { id: 'midiFx', label: 'MIDI FX / Arp' },
  { id: 'dawBridge', label: 'DAW / Host Bridge' },
];

export function createEmptyPlugin(overrides?: Partial<MidiPluginEntry>): MidiPluginEntry {
  return {
    id: `plg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    vendor: '',
    format: 'VST3',
    category: 'instrument',
    soundMode: 'plugin',
    channelOut: 0,
    bankMsb: null,
    bankLsb: null,
    programNumber: null,
    zoneLowNote: 0,
    zoneHighNote: 127,
    octaveShift: 0,
    transpose: 0,
    velocityCurve: 'linear',
    sendLocalControlCc: true,
    ccParams: [],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

export function findMatchingPluginRule(
  device: MidiPortDevice,
  rules: DevicePluginMapRule[],
  plugins: MidiPluginEntry[]
): { rule: DevicePluginMapRule; plugin: MidiPluginEntry } | null {
  const nameLower = device.name.trim().toLowerCase();
  // Prefer exact name match first, then longest substring match
  const candidates = rules
    .filter((r) => {
      const m = r.deviceMatch.trim().toLowerCase();
      return Boolean(m && (nameLower === m || nameLower.includes(m)));
    })
    .sort((a, b) => {
      const aExact = a.deviceMatch.trim().toLowerCase() === nameLower ? 1 : 0;
      const bExact = b.deviceMatch.trim().toLowerCase() === nameLower ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return b.deviceMatch.length - a.deviceMatch.length;
    });

  for (const rule of candidates) {
    const plugin = plugins.find((p) => p.id === rule.pluginId);
    if (plugin) return { rule, plugin };
  }
  return null;
}

export function bytesFromHex(hex: string): number[] {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (clean.length < 4 || clean.length % 2 !== 0) return [];
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 2) {
    bytes.push(parseInt(clean.slice(i, i + 2), 16));
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

function detectFormatFromFileName(fileName: string): PluginFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.vst3')) return 'VST3';
  if (lower.endsWith('.component') || lower.endsWith('.au') || lower.endsWith('.aupreset')) return 'AU';
  if (lower.endsWith('.clap')) return 'CLAP';
  if (lower.endsWith('.lv2')) return 'LV2';
  if (lower.endsWith('.fxp') || lower.endsWith('.fxb') || lower.endsWith('.vstpreset')) return 'FXP';
  if (lower.endsWith('.syx')) return 'SYX';
  if (lower.endsWith('.dll')) return 'VST3';
  if (lower.endsWith('.midimap')) return 'MIDIMAP';
  return null;
}

function stripPluginName(fileName: string): string {
  return fileName
    .replace(/\.(vst3|component|au|aupreset|clap|lv2|fxp|fxb|vstpreset|syx|dll|midimap|json|txt|csv)$/i, '')
    .replace(/[_]+/g, ' ')
    .trim();
}

function parseCcLines(text: string): PluginCcParam[] {
  const out: PluginCcParam[] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    // Match: "CC 74 Cutoff = 96" or "74, Cutoff, 96" or "74:96"
    const m1 = line.match(/^(?:cc\s*#?\s*)?(\d{1,3})\s*[,:=]\s*([^,=:]+?)(?:\s*[,:=]\s*(\d{1,3}))?$/i);
    if (m1) {
      const cc = Number(m1[1]);
      const maybeVal = m1[3] !== undefined ? Number(m1[3]) : Number(m1[2]);
      if (cc >= 0 && cc <= 127 && Number.isFinite(maybeVal)) {
        const val = Math.max(0, Math.min(127, Math.round(maybeVal)));
        const name = m1[3] !== undefined ? m1[2].trim() : `CC #${cc}`;
        out.push({ cc, name: name || `CC #${cc}`, value: val });
      }
    }
  }
  return out;
}

export interface ParsedImportResult {
  plugins: MidiPluginEntry[];
  rules: DevicePluginMapRule[];
  skipped: number;
}

/**
 * Parses real user-dropped plugin files, folders, SysEx patches, JSON MIDI maps, or CC tables.
 * For binary plugin bundles (.vst3/.clap/.component/.dll), extracts clean metadata from path/filename.
 */
export async function parsePluginFiles(fileList: FileList | File[]): Promise<ParsedImportResult> {
  const files = Array.from(fileList);
  const plugins: MidiPluginEntry[] = [];
  const rules: DevicePluginMapRule[] = [];
  const seenNames = new Set<string>();
  let skipped = 0;

  for (const file of files) {
    const lower = file.name.toLowerCase();
    const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';

    // 1. If a folder picker descends inside a macOS/Windows `.vst3` / `.component` / `.lv2` bundle,
    //    grab the top-level bundle name once instead of every internal DLL/resource file.
    const bundleMatch = relPath.match(/([^/\\]+)\.(vst3|component|lv2|clap)(?:[/\\]|$)/i);
    if (bundleMatch) {
      const bundleName = bundleMatch[1].replace(/[_]+/g, ' ').trim();
      const ext = bundleMatch[2].toLowerCase();
      const fmt: PluginFormat =
        ext === 'vst3' ? 'VST3' : ext === 'component' ? 'AU' : ext === 'clap' ? 'CLAP' : 'LV2';
      const key = `${fmt}::${bundleName.toLowerCase()}`;
      if (!seenNames.has(key)) {
        seenNames.add(key);
        plugins.push(
          createEmptyPlugin({
            name: bundleName,
            vendor: 'Imported Plugin Bundle',
            format: fmt,
            category: 'instrument',
            soundMode: 'plugin',
            sourceFileName: `${bundleMatch[1]}.${bundleMatch[2]}`,
          })
        );
      }
      continue;
    }

    // 2. JSON bundle or generic MIDI CC map
    if (lower.endsWith('.json') || lower.endsWith('.midimap')) {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (Array.isArray(parsed.plugins)) {
          // SignalHub PluginBundleExport
          for (const item of parsed.plugins as MidiPluginEntry[]) {
            if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
            plugins.push(
              createEmptyPlugin({
                ...item,
                id: item.id || `plg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                ccParams: Array.isArray(item.ccParams) ? item.ccParams : [],
              })
            );
          }
          if (Array.isArray(parsed.rules)) {
            for (const r of parsed.rules as DevicePluginMapRule[]) {
              if (!r || !r.pluginId || !r.deviceMatch) continue;
              rules.push({ ...r });
            }
          }
        } else if (typeof parsed.name === 'string' || parsed.ccs || parsed.ccParams || parsed.mappings) {
          const rawCcs = (parsed.ccParams ?? parsed.ccs ?? parsed.mappings ?? []) as Record<string, unknown>[];
          const ccParams: PluginCcParam[] = Array.isArray(rawCcs)
            ? rawCcs
                .map((c) => {
                  const cc = Number(c.cc ?? c.controller ?? c.number);
                  const val = Number(c.value ?? c.val ?? 0);
                  if (!Number.isFinite(cc) || cc < 0 || cc > 127) return null;
                  return {
                    cc: Math.round(cc),
                    name: String(c.name ?? c.label ?? `CC #${Math.round(cc)}`),
                    value: Math.max(0, Math.min(127, Math.round(Number.isFinite(val) ? val : 0))),
                  };
                })
                .filter((x): x is PluginCcParam => x !== null)
            : [];
          plugins.push(
            createEmptyPlugin({
              name: String(parsed.name || stripPluginName(file.name)),
              vendor: String(parsed.vendor || 'MIDI Map'),
              format: 'MIDIMAP',
              channelOut: Number(parsed.channelOut ?? parsed.channel ?? 0) || 0,
              bankMsb: parsed.bankMsb !== undefined && parsed.bankMsb !== null ? Number(parsed.bankMsb) : null,
              bankLsb: parsed.bankLsb !== undefined && parsed.bankLsb !== null ? Number(parsed.bankLsb) : null,
              programNumber:
                parsed.programNumber !== undefined && parsed.programNumber !== null
                  ? Number(parsed.programNumber)
                  : parsed.program !== undefined && parsed.program !== null
                    ? Number(parsed.program)
                    : null,
              ccParams,
              sourceFileName: file.name,
            })
          );
        } else {
          skipped += 1;
        }
      } catch {
        skipped += 1;
      }
      continue;
    }

    // 3. SysEx patch (.syx)
    if (lower.endsWith('.syx')) {
      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const hex = bytesToHex(buf.slice(0, 4096));
        plugins.push(
          createEmptyPlugin({
            name: stripPluginName(file.name),
            vendor: 'SysEx Patch',
            format: 'SYX',
            category: 'fmPatch',
            soundMode: 'midiControl',
            sysexHex: hex,
            sourceFileName: file.name,
            notes: `Imported ${buf.length} SysEx bytes`,
          })
        );
      } catch {
        skipped += 1;
      }
      continue;
    }

    // 4. Plain text / CSV CC map
    if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
      try {
        const text = await file.text();
        const ccParams = parseCcLines(text);
        if (ccParams.length > 0) {
          plugins.push(
            createEmptyPlugin({
              name: stripPluginName(file.name),
              vendor: 'Imported CC List',
              format: 'MIDIMAP',
              ccParams,
              sourceFileName: file.name,
            })
          );
        } else {
          skipped += 1;
        }
      } catch {
        skipped += 1;
      }
      continue;
    }

    // 5. Direct plugin binary/preset file (.vst3, .dll, .component, .clap, .lv2, .fxp, .vstpreset)
    const fmt = detectFormatFromFileName(file.name);
    if (fmt) {
      const name = stripPluginName(file.name);
      const key = `${fmt}::${name.toLowerCase()}`;
      if (name && !seenNames.has(key)) {
        seenNames.add(key);
        plugins.push(
          createEmptyPlugin({
            name,
            vendor: fmt === 'FXP' ? 'Plugin Preset' : 'Local Plugin',
            format: fmt,
            category: fmt === 'FXP' ? 'instrument' : 'instrument',
            soundMode: 'plugin',
            sourceFileName: file.name,
          })
        );
      }
      continue;
    }

    skipped += 1;
  }

  return { plugins, rules, skipped };
}

export function buildPluginBundleJson(
  plugins: MidiPluginEntry[],
  rules: DevicePluginMapRule[]
): string {
  const payload: PluginBundleExport = {
    version: 1,
    exportedAt: new Date().toISOString(),
    plugins,
    rules,
  };
  return JSON.stringify(payload, null, 2);
}
