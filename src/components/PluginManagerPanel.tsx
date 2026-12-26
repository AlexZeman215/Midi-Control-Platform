import React, { useMemo, useRef, useState } from 'react';
import {
  Blocks,
  Download,
  FolderOpen,
  Link2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DeviceParameters,
  DevicePluginMapRule,
  KeybedVelocityCurve,
  MidiPluginEntry,
  MidiPortDevice,
  PluginCategory,
  PluginCcParam,
  PluginFormat,
  SoundEngineMode,
} from '../types/midi';
import {
  PLUGIN_CATEGORY_OPTIONS,
  PLUGIN_FORMAT_OPTIONS,
  buildPluginBundleJson,
  createEmptyPlugin,
  findMatchingPluginRule,
  parsePluginFiles,
} from '../data/plugins';
import { DEFAULT_DEVICE_PARAMS, SOUND_MODE_OPTIONS, midiNoteToName } from '../data/presets';

interface PluginManagerPanelProps {
  plugins: MidiPluginEntry[];
  rules: DevicePluginMapRule[];
  inputs: MidiPortDevice[];
  outputs: MidiPortDevice[];
  deviceParams: Record<string, DeviceParameters>;
  autoLoadEnabled: boolean;
  onToggleAutoLoad: () => void;
  onUpsertPlugin: (plugin: MidiPluginEntry) => void;
  onImportBundle: (plugins: MidiPluginEntry[], rules: DevicePluginMapRule[]) => void;
  onDeletePlugin: (pluginId: string) => void;
  onUpsertRule: (rule: DevicePluginMapRule) => void;
  onDeleteRule: (ruleId: string) => void;
  onLoadPluginToDevice: (
    inputDevice: MidiPortDevice,
    plugin: MidiPluginEntry,
    targetOutputId: string | null
  ) => void;
  onLoadAllMapped: () => void;
  onNotify: (msg: string) => void;
}

export const PluginManagerPanel: React.FC<PluginManagerPanelProps> = ({
  plugins,
  rules,
  inputs,
  outputs,
  deviceParams,
  autoLoadEnabled,
  onToggleAutoLoad,
  onUpsertPlugin,
  onImportBundle,
  onDeletePlugin,
  onUpsertRule,
  onDeleteRule,
  onLoadPluginToDevice,
  onLoadAllMapped,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState<'ALL' | PluginFormat>('ALL');
  const [editingPlugin, setEditingPlugin] = useState<MidiPluginEntry | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [customMatchText, setCustomMatchText] = useState('');
  const [customPluginId, setCustomPluginId] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const filteredPlugins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plugins.filter((p) => {
      if (formatFilter !== 'ALL' && p.format !== formatFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.vendor.toLowerCase().includes(q) ||
        p.format.toLowerCase().includes(q)
      );
    });
  }, [plugins, search, formatFilter]);

  const handleFilesSelected = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    const res = await parsePluginFiles(files);
    if (res.plugins.length === 0 && res.rules.length === 0) {
      onNotify(
        res.skipped > 0
          ? `No supported plugin or map files found (${res.skipped} skipped)`
          : 'No plugins imported'
      );
      return;
    }
    onImportBundle(res.plugins, res.rules);
    onNotify(
      `Imported ${res.plugins.length} plugin${res.plugins.length === 1 ? '' : 's'}${
        res.rules.length > 0 ? ` and ${res.rules.length} map rule${res.rules.length === 1 ? '' : 's'}` : ''
      }`
    );
  };

  const handleExport = () => {
    const json = buildPluginBundleJson(plugins, rules);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'signalhub-midi-plugins.json';
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${plugins.length} plugins and ${rules.length} device maps`);
  };

  const handleQuickBindDevice = (
    device: MidiPortDevice,
    pluginId: string,
    targetOutputId: string | null
  ) => {
    const existing = rules.find(
      (r) => r.deviceMatch.trim().toLowerCase() === device.name.trim().toLowerCase()
    );
    if (!pluginId) {
      if (existing) onDeleteRule(existing.id);
      return;
    }
    const nextRule: DevicePluginMapRule = existing
      ? { ...existing, pluginId, targetOutputId }
      : {
          id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pluginId,
          deviceMatch: device.name,
          targetOutputId,
          autoLoadOnConnect: true,
        };
    onUpsertRule(nextRule);
    const plg = plugins.find((p) => p.id === pluginId);
    if (plg) {
      onLoadPluginToDevice(device, plg, targetOutputId);
    }
  };

  const handleAddCustomRule = () => {
    const match = customMatchText.trim();
    const pid = customPluginId || plugins[0]?.id;
    if (!match || !pid) return;
    onUpsertRule({
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pluginId: pid,
      deviceMatch: match,
      targetOutputId: null,
      autoLoadOnConnect: true,
    });
    setCustomMatchText('');
    onNotify(`Added auto-load rule for "${match}"`);
  };

  // Rules not matching any currently connected input (so users still see/edit saved offline rules)
  const offlineRules = useMemo(() => {
    return rules.filter((r) => {
      const m = r.deviceMatch.trim().toLowerCase();
      return !inputs.some((inp) => {
        const n = inp.name.trim().toLowerCase();
        return n === m || n.includes(m);
      });
    });
  }, [rules, inputs]);

  return (
    <div
      className="space-y-5"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleFilesSelected(e.dataTransfer.files);
      }}
    >
      {/* Hidden File & Folder Pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".json,.midimap,.syx,.txt,.csv,.vst3,.component,.clap,.lv2,.dll,.fxp,.fxb,.vstpreset,.aupreset"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top Control Header */}
      <section className="bg-[#151820] border border-[#272C38] rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-md bg-[#1B1F29] border border-[#272C38] flex items-center justify-center text-[#38BDF8] shrink-0">
            <Blocks className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[#E8ECF2] tracking-tight">
              MIDI Plugin Manager &amp; Auto-Map
            </h1>
            <p className="text-xs text-[#8C96A8] truncate">
              Import VST/AU/MIDI maps &amp; SysEx patches, then auto-load them onto matching MIDI devices.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#2F3646] rounded-md cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoLoadEnabled}
              onChange={onToggleAutoLoad}
              className="accent-[#22C55E] cursor-pointer"
            />
            Auto-Load on Connect
          </label>

          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#F59E0B]" />
            Import Plugin Folder
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#38BDF8]" />
            Import Map / .syx
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={plugins.length === 0 && rules.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] disabled:opacity-40 border border-[#2F3646] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#8C96A8]" />
            Export
          </button>

          <button
            type="button"
            onClick={() => setEditingPlugin(createEmptyPlugin())}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Plugin
          </button>
        </div>
      </section>

      {/* Drop Highlight Strip */}
      {isDragging && (
        <div className="rounded-lg border-2 border-dashed border-[#38BDF8] bg-[#38BDF8]/10 px-6 py-8 text-center text-sm font-medium text-[#E8ECF2]">
          Drop .vst3, .clap, .component, .fxp, .syx, .midimap, .json, or CC .txt/.csv files to add to MIDI Manager
        </div>
      )}

      {/* Honest Browser Scope Note */}
      <div className="px-4 py-2.5 rounded-md bg-[#12151C] border border-[#272C38] text-[11px] text-[#8C96A8] leading-relaxed">
        Select your computer&apos;s plugin folder or drop MIDI map / <span className="font-mono text-[#CBD5E1]">.syx</span> files to catalog them here. Browsers cannot execute native C++ VST3/AU audio binaries directly, so SignalHub routes MIDI to your host/bridge output and automatically pushes each plugin&apos;s Channel, Bank MSB/LSB, Program Change, Local Control (<span className="font-mono text-[#CBD5E1]">CC #122</span>), Key Zone, and Init CC values straight onto your MIDI device whenever it connects.
      </div>

      {/* Main Two-Column Manager */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Plugin Library */}
        <section className="xl:col-span-6 bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#272C38] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#E8ECF2]">
                Plugin Library
              </h2>
              <p className="text-[11px] text-[#8C96A8] font-mono tabular-nums">
                {plugins.length} registered
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6C7587] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search plugins…"
                  className="h-8 pl-8 pr-2.5 w-44 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] placeholder:text-[#6C7587] focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
              <select
                value={formatFilter}
                onChange={(e) => setFormatFilter(e.target.value as 'ALL' | PluginFormat)}
                aria-label="Filter plugins by format"
                className="h-8 px-2 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] cursor-pointer"
              >
                <option value="ALL">All Formats</option>
                {PLUGIN_FORMAT_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.id}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredPlugins.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <p className="text-sm font-medium text-[#E8ECF2]">
                {plugins.length === 0
                  ? 'No MIDI plugins added yet'
                  : 'No plugins match your filter'}
              </p>
              <p className="text-xs text-[#8C96A8] max-w-md mx-auto">
                Click <strong className="text-[#E8ECF2]">Import Plugin Folder</strong> to pull in names from your VST3/AU/CLAP folder, drop a <span className="font-mono">.syx</span> or <span className="font-mono">.json</span> MIDI map, or create a plugin entry manually.
              </p>
              {plugins.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#2F3646] hover:border-[#F59E0B] rounded cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#F59E0B]" />
                    Scan Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingPlugin(createEmptyPlugin())}
                    className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Create Plugin Entry
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#272C38] max-h-[540px] overflow-y-auto">
              {filteredPlugins.map((plg) => {
                const modeMeta = SOUND_MODE_OPTIONS.find((m) => m.id === plg.soundMode);
                const mappedCount = rules.filter((r) => r.pluginId === plg.id).length;
                return (
                  <div
                    key={plg.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#1B1F29]/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#E8ECF2] truncate">
                          {plg.name}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#1B1F29] border border-[#2F3646] text-[#38BDF8] shrink-0">
                          {plg.format}
                        </span>
                        {plg.sysexHex && (
                          <span className="text-[10px] font-mono text-[#F59E0B] shrink-0">
                            SysEx
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-[#8C96A8]">
                        <span>{modeMeta?.shortLabel ?? plg.soundMode}</span>
                        <span>·</span>
                        <span>{plg.channelOut > 0 ? `Ch ${plg.channelOut}` : 'Keep Ch'}</span>
                        {plg.programNumber !== null && (
                          <>
                            <span>·</span>
                            <span className="text-[#E8ECF2]">PC #{plg.programNumber}</span>
                          </>
                        )}
                        {(plg.bankMsb !== null || plg.bankLsb !== null) && (
                          <>
                            <span>·</span>
                            <span>
                              Bank {plg.bankMsb ?? 0}/{plg.bankLsb ?? 0}
                            </span>
                          </>
                        )}
                        {plg.ccParams.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-[#22C55E]">{plg.ccParams.length} CCs</span>
                          </>
                        )}
                        {mappedCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-[#F59E0B]">
                              Mapped ({mappedCount})
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {inputs.length > 0 && (
                        <select
                          value=""
                          aria-label={`Load ${plg.name} onto a MIDI device`}
                          onChange={(e) => {
                            const dev = inputs.find((i) => i.id === e.target.value);
                            if (dev) {
                              onLoadPluginToDevice(dev, plg, null);
                            }
                          }}
                          className="h-8 px-2 text-[11px] font-medium bg-[#1B1F29] border border-[#2F3646] hover:border-[#22C55E] rounded text-[#E8ECF2] cursor-pointer max-w-[130px]"
                        >
                          <option value="">Load on…</option>
                          {inputs.map((inp) => (
                            <option key={inp.id} value={inp.id}>
                              {inp.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingPlugin({ ...plg, ccParams: plg.ccParams.map((c) => ({ ...c })) })}
                        title="Edit plugin map & MIDI settings"
                        aria-label={`Edit ${plg.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePlugin(plg.id)}
                        title="Remove plugin"
                        aria-label={`Delete ${plg.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#8C96A8] hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Device Auto-Load Map */}
        <section className="xl:col-span-6 bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#272C38] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#E8ECF2]">
                Auto-Load Device Map
              </h2>
              <p className="text-[11px] text-[#8C96A8]">
                Assign a plugin to each MIDI IN device so it loads automatically on connect.
              </p>
            </div>
            <button
              type="button"
              onClick={onLoadAllMapped}
              disabled={rules.length === 0 || inputs.length === 0}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#22C55E] hover:bg-[#4ADE80] disabled:opacity-40 rounded-md transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Load All Now
            </button>
          </div>

          <div className="divide-y divide-[#272C38]">
            {inputs.length === 0 ? (
              <div className="px-5 py-8 text-xs text-[#8C96A8] text-center">
                No MIDI IN devices connected yet. Plug in a controller or add a custom match rule below.
              </div>
            ) : (
              inputs.map((inp) => {
                const matched = findMatchingPluginRule(inp, rules, plugins);
                const params = { ...DEFAULT_DEVICE_PARAMS, ...(deviceParams[inp.id] ?? {}) };
                const activePlg = params.activePluginId
                  ? plugins.find((p) => p.id === params.activePluginId) ?? null
                  : null;
                return (
                  <div key={inp.id} className="px-5 py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#22C55E] shrink-0" />
                        <span className="text-sm font-semibold text-[#E8ECF2] truncate">
                          {inp.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[#8C96A8] shrink-0">
                        {activePlg ? (
                          <span className="text-[#38BDF8]">Loaded: {activePlg.name}</span>
                        ) : (
                          'No plugin loaded'
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <select
                        value={matched?.rule.pluginId ?? ''}
                        aria-label={`Auto-load plugin for ${inp.name}`}
                        onChange={(e) =>
                          handleQuickBindDevice(inp, e.target.value, matched?.rule.targetOutputId ?? null)
                        }
                        className="sm:col-span-5 h-8 px-2.5 text-xs bg-[#0F1115] border border-[#2F3646] rounded text-[#E8ECF2] cursor-pointer"
                      >
                        <option value="">Unassigned (manual)</option>
                        {plugins.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.format})
                          </option>
                        ))}
                      </select>

                      <select
                        value={matched?.rule.targetOutputId ?? ''}
                        disabled={!matched}
                        aria-label={`Target output host for ${inp.name}`}
                        onChange={(e) => {
                          if (!matched) return;
                          onUpsertRule({
                            ...matched.rule,
                            targetOutputId: e.target.value || null,
                          });
                        }}
                        className="sm:col-span-4 h-8 px-2 text-xs bg-[#0F1115] border border-[#272C38] disabled:opacity-40 rounded text-[#E8ECF2] cursor-pointer"
                      >
                        <option value="">Paired / Default Out</option>
                        {outputs.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>

                      <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={!matched}
                          onClick={() => {
                            if (matched) {
                              onLoadPluginToDevice(inp, matched.plugin, matched.rule.targetOutputId);
                            }
                          }}
                          className="h-8 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium bg-[#1B1F29] border border-[#2F3646] hover:border-[#22C55E] disabled:opacity-40 text-[#E8ECF2] rounded cursor-pointer"
                        >
                          <Play className="w-3 h-3 text-[#22C55E] fill-current" />
                          Load
                        </button>
                        {matched && (
                          <button
                            type="button"
                            onClick={() => onDeleteRule(matched.rule.id)}
                            aria-label={`Clear auto-load rule for ${inp.name}`}
                            className="h-8 w-8 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#8C96A8] hover:text-[#EF4444] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {matched && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8C96A8]">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={matched.rule.autoLoadOnConnect}
                            onChange={(e) =>
                              onUpsertRule({
                                ...matched.rule,
                                autoLoadOnConnect: e.target.checked,
                              })
                            }
                            className="accent-[#22C55E]"
                          />
                          Auto-load when connected
                        </label>
                        {matched.rule.lastLoadedAt && (
                          <span className="font-mono text-[10px]">
                            Last loaded {new Date(matched.rule.lastLoadedAt).toLocaleTimeString()}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Saved Offline / Pattern Rules */}
            {offlineRules.length > 0 && (
              <div className="bg-[#12151C] px-5 py-3 space-y-2">
                <div className="text-[11px] font-medium text-[#8C96A8]">
                  Saved Rules (Waiting for device)
                </div>
                {offlineRules.map((rule) => {
                  const plg = plugins.find((p) => p.id === rule.pluginId);
                  return (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between gap-2 text-xs bg-[#151820] border border-[#272C38] rounded px-3 py-2"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <Link2 className="w-3.5 h-3.5 text-[#8C96A8] shrink-0" />
                        <span className="font-mono text-[#E8ECF2] truncate">{rule.deviceMatch}</span>
                        <span className="text-[#6C7587]">→</span>
                        <span className="text-[#38BDF8] truncate">{plg?.name ?? 'Missing plugin'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteRule(rule.id)}
                        className="text-[#8C96A8] hover:text-[#EF4444] cursor-pointer"
                        aria-label={`Remove rule for ${rule.deviceMatch}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add Custom Pattern Rule Footer */}
          <div className="px-5 py-3.5 border-t border-[#272C38] bg-[#12151C] space-y-2">
            <div className="text-[11px] font-medium text-[#8C96A8]">
              Add Device Name Match Rule (persists across USB re-plugs)
            </div>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={customMatchText}
                onChange={(e) => setCustomMatchText(e.target.value)}
                placeholder="e.g. STARRYKEY-37 or MiniBrute"
                className="flex-1 min-w-[160px] h-8 px-2.5 text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] placeholder:text-[#6C7587]"
              />
              <select
                value={customPluginId || plugins[0]?.id || ''}
                onChange={(e) => setCustomPluginId(e.target.value)}
                className="h-8 px-2 text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] max-w-[180px]"
              >
                {plugins.length === 0 ? (
                  <option value="">Add plugin first</option>
                ) : (
                  plugins.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={handleAddCustomRule}
                disabled={!customMatchText.trim() || plugins.length === 0}
                className="h-8 px-3 text-xs font-semibold bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-40 text-[#0F1115] rounded whitespace-nowrap cursor-pointer"
              >
                Bind
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Create / Edit Plugin Modal */}
      {editingPlugin && (
        <PluginEditorModal
          plugin={editingPlugin}
          onClose={() => setEditingPlugin(null)}
          onSave={(saved) => {
            onUpsertPlugin(saved);
            setEditingPlugin(null);
            onNotify(`Saved plugin "${saved.name}"`);
          }}
        />
      )}
    </div>
  );
};

interface PluginEditorModalProps {
  plugin: MidiPluginEntry;
  onClose: () => void;
  onSave: (plugin: MidiPluginEntry) => void;
}

const PluginEditorModal: React.FC<PluginEditorModalProps> = ({ plugin, onClose, onSave }) => {
  const [draft, setDraft] = useState<MidiPluginEntry>(plugin);
  const [newCcNum, setNewCcNum] = useState(74);
  const [newCcName, setNewCcName] = useState('Filter Cutoff');
  const [newCcVal, setNewCcVal] = useState(96);

  const addCc = () => {
    const cc = Math.max(0, Math.min(127, Math.round(newCcNum)));
    const val = Math.max(0, Math.min(127, Math.round(newCcVal)));
    setDraft((prev) => ({
      ...prev,
      ccParams: [...prev.ccParams, { cc, name: newCcName.trim() || `CC #${cc}`, value: val }],
    }));
    setNewCcName('');
  };

  const updateCc = (idx: number, patch: Partial<PluginCcParam>) => {
    setDraft((prev) => ({
      ...prev,
      ccParams: prev.ccParams.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
  };

  const removeCc = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      ccParams: prev.ccParams.filter((_, i) => i !== idx),
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit MIDI Plugin"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg bg-[#151820] border border-[#2F3646] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#272C38] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#E8ECF2]">
            {plugin.name ? `Edit Plugin: ${plugin.name}` : 'Add MIDI Plugin / Map'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#8C96A8] hover:text-[#E8ECF2] cursor-pointer"
            aria-label="Close editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Plugin Name *</label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g. Vital, Serum, Dexed, Analog Lab"
                className="w-full h-9 px-3 bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Vendor / Host</label>
              <input
                type="text"
                value={draft.vendor}
                onChange={(e) => setDraft({ ...draft, vendor: e.target.value })}
                placeholder="e.g. Arturia, Native Instruments, DAW"
                className="w-full h-9 px-3 bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Format</label>
              <select
                value={draft.format}
                onChange={(e) => setDraft({ ...draft, format: e.target.value as PluginFormat })}
                className="w-full h-9 px-2 bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              >
                {PLUGIN_FORMAT_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Category</label>
              <select
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value as PluginCategory })}
                className="w-full h-9 px-2 bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              >
                {PLUGIN_CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Device Sound Mode</label>
              <select
                value={draft.soundMode}
                onChange={(e) => setDraft({ ...draft, soundMode: e.target.value as SoundEngineMode })}
                className="w-full h-9 px-2 bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              >
                {SOUND_MODE_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Bank / Program / Channel */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#272C38]">
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">MIDI Channel</label>
              <select
                value={draft.channelOut}
                onChange={(e) => setDraft({ ...draft, channelOut: Number(e.target.value) })}
                className="w-full h-9 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              >
                <option value={0}>Keep Source</option>
                {Array.from({ length: 16 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Ch {i + 1}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Bank MSB (CC0)</label>
              <input
                type="number"
                min={0}
                max={127}
                value={draft.bankMsb ?? ''}
                placeholder="—"
                onChange={(e) =>
                  setDraft({ ...draft, bankMsb: e.target.value === '' ? null : Number(e.target.value) })
                }
                className="w-full h-9 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Bank LSB (CC32)</label>
              <input
                type="number"
                min={0}
                max={127}
                value={draft.bankLsb ?? ''}
                placeholder="—"
                onChange={(e) =>
                  setDraft({ ...draft, bankLsb: e.target.value === '' ? null : Number(e.target.value) })
                }
                className="w-full h-9 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Program # (PC)</label>
              <input
                type="number"
                min={0}
                max={127}
                value={draft.programNumber ?? ''}
                placeholder="—"
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    programNumber: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="w-full h-9 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
            </div>
          </div>

          {/* Zone / Octave / Velocity */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">
                Zone Low ({midiNoteToName(draft.zoneLowNote)})
              </label>
              <input
                type="number"
                min={0}
                max={127}
                value={draft.zoneLowNote}
                onChange={(e) =>
                  setDraft({ ...draft, zoneLowNote: Math.max(0, Math.min(draft.zoneHighNote, Number(e.target.value) || 0)) })
                }
                className="w-full h-9 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">
                Zone High ({midiNoteToName(draft.zoneHighNote)})
              </label>
              <input
                type="number"
                min={0}
                max={127}
                value={draft.zoneHighNote}
                onChange={(e) =>
                  setDraft({ ...draft, zoneHighNote: Math.min(127, Math.max(draft.zoneLowNote, Number(e.target.value) || 127)) })
                }
                className="w-full h-9 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Octave Shift</label>
              <select
                value={draft.octaveShift}
                onChange={(e) => setDraft({ ...draft, octaveShift: Number(e.target.value) })}
                className="w-full h-9 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              >
                {[-2, -1, 0, 1, 2].map((v) => (
                  <option key={v} value={v}>
                    {v > 0 ? `+${v}` : v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#8C96A8] mb-1">Velocity Curve</label>
              <select
                value={draft.velocityCurve}
                onChange={(e) =>
                  setDraft({ ...draft, velocityCurve: e.target.value as KeybedVelocityCurve })
                }
                className="w-full h-9 px-2 bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              >
                <option value="linear">Linear</option>
                <option value="soft">Soft</option>
                <option value="hard">Hard</option>
                <option value="fixed100">Fixed 100</option>
                <option value="fixed127">Fixed 127</option>
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.sendLocalControlCc}
              onChange={(e) => setDraft({ ...draft, sendLocalControlCc: e.target.checked })}
              className="accent-[#F59E0B]"
            />
            Send Local Control (CC #122) to paired keyboard when loading this plugin
          </label>

          {/* Init CC Parameters */}
          <div className="pt-3 border-t border-[#272C38] space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C96A8]">
              Init CC Parameter Map ({draft.ccParams.length})
            </div>
            {draft.ccParams.map((cc, idx) => (
              <div key={`${cc.cc}-${idx}`} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="number"
                  min={0}
                  max={127}
                  value={cc.cc}
                  onChange={(e) => updateCc(idx, { cc: Number(e.target.value) })}
                  className="col-span-2 h-8 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
                />
                <input
                  type="text"
                  value={cc.name}
                  onChange={(e) => updateCc(idx, { name: e.target.value })}
                  className="col-span-6 h-8 px-2 bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
                />
                <input
                  type="number"
                  min={0}
                  max={127}
                  value={cc.value}
                  onChange={(e) => updateCc(idx, { value: Number(e.target.value) })}
                  className="col-span-3 h-8 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
                />
                <button
                  type="button"
                  onClick={() => removeCc(idx)}
                  className="col-span-1 h-8 flex items-center justify-center text-[#8C96A8] hover:text-[#EF4444] cursor-pointer"
                  aria-label="Remove CC parameter"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <div className="grid grid-cols-12 gap-2 items-center pt-1">
              <input
                type="number"
                min={0}
                max={127}
                value={newCcNum}
                onChange={(e) => setNewCcNum(Number(e.target.value))}
                placeholder="CC"
                className="col-span-2 h-8 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
              <input
                type="text"
                value={newCcName}
                onChange={(e) => setNewCcName(e.target.value)}
                placeholder="Parameter name"
                className="col-span-5 h-8 px-2 bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
              <input
                type="number"
                min={0}
                max={127}
                value={newCcVal}
                onChange={(e) => setNewCcVal(Number(e.target.value))}
                placeholder="Val"
                className="col-span-2 h-8 px-2 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
              />
              <button
                type="button"
                onClick={addCc}
                className="col-span-3 h-8 px-2 bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded text-[#E8ECF2] font-medium cursor-pointer"
              >
                + Add CC
              </button>
            </div>
          </div>

          {/* Optional SysEx Hex */}
          <div className="pt-2 border-t border-[#272C38]">
            <label className="block text-[11px] text-[#8C96A8] mb-1">
              Optional SysEx Init Hex (F0 … F7)
            </label>
            <textarea
              rows={2}
              value={draft.sysexHex ?? ''}
              onChange={(e) => setDraft({ ...draft, sysexHex: e.target.value })}
              placeholder="F0 41 10 00 ... F7"
              className="w-full px-3 py-2 font-mono text-[11px] bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#272C38] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#2F3646] rounded-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!draft.name.trim()}
            onClick={() => onSave({ ...draft, name: draft.name.trim() })}
            className="h-9 px-4 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-40 rounded-md cursor-pointer"
          >
            Save Plugin
          </button>
        </div>
      </div>
    </div>
  );
};
