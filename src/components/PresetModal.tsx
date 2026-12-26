import React, { useState, useRef } from 'react';
import {
  X,
  Plus,
  Copy,
  Trash2,
  Download,
  Upload,
  Check,
  Cpu,
  FileCode2,
  BookOpen,
  ExternalLink,
  Link2,
  Terminal,
  ChevronDown,
  ChevronUp,
  GitBranch,
  ShieldCheck,
} from 'lucide-react';
import { HubPreset } from '../types/midi';
import {
  KICK_CV_INPUT_TARGET_LABELS,
  KICK_CV_RANGE_LABELS,
  KICK_CV_ROLE_LABELS,
  KickCvGateRole,
  KickCvInputTarget,
  KickCvRange,
  KickHardwareConfig,
  KickPadMode,
  KickTouchStripRole,
  RigSnapshotInfo,
  SIGNALHUB_APP_URL,
  SignalHubRigBundle,
  parseRigBundle,
} from '../data/kickRigBundle';

interface PresetModalProps {
  isOpen: boolean;
  onClose: () => void;
  presets: HubPreset[];
  activePresetId: string;
  pluginCount: number;
  ruleCount: number;
  kickConfig: KickHardwareConfig;
  onUpdateKickConfig: (next: KickHardwareConfig) => void;
  onExportRigBundle: () => void;
  onImportRigBundle: (bundle: SignalHubRigBundle) => void;
  onExportKickHeader: () => void;
  onExportKickGuide: () => void;
  onExportKickLinkHtml: () => void;
  onExportKickLinkUrl: () => void;
  onExportKickAdapter: () => void;
  onExportKickCheck: () => void;
  onExportKickCMake: () => void;
  onExportCopilotPrompt: () => void;
  onGetCopilotPrompt: () => string;
  onExportKickBridge: () => void;
  onExportCopilotBridgePrompt: () => void;
  onGetCopilotBridgePrompt: () => string;
  onGetRigSnapshot: () => RigSnapshotInfo;
  connectedMidiInCount: number;
  connectedMidiOutCount: number;
  onSelectPreset: (id: string) => void;
  onSaveAsNew: (name: string, description: string) => void;
  onDuplicatePreset: (id: string) => void;
  onRenamePreset: (id: string, name: string) => void;
  onDeletePreset: (id: string) => void;
  onImportPresets: (presets: HubPreset[]) => void;
}

export const PresetModal: React.FC<PresetModalProps> = ({
  isOpen,
  onClose,
  presets,
  activePresetId,
  pluginCount,
  ruleCount,
  kickConfig,
  onUpdateKickConfig,
  onExportRigBundle,
  onImportRigBundle,
  onExportKickHeader,
  onExportKickGuide,
  onExportKickLinkHtml,
  onExportKickLinkUrl,
  onExportKickAdapter,
  onExportKickCheck,
  onExportKickCMake,
  onExportCopilotPrompt,
  onGetCopilotPrompt,
  onExportKickBridge,
  onExportCopilotBridgePrompt,
  onGetCopilotBridgePrompt,
  onGetRigSnapshot,
  connectedMidiInCount,
  connectedMidiOutCount,
  onSelectPreset,
  onSaveAsNew,
  onDuplicatePreset,
  onRenamePreset,
  onDeletePreset,
  onImportPresets,
}) => {
  const [modalTab, setModalTab] = useState<'snapshots' | 'kick' | 'guide'>('snapshots');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [showBridgePreview, setShowBridgePreview] = useState(false);
  const handleCopySnippet = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [rigStatus, setRigStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rigFileRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onSaveAsNew(trimmed, newDesc.trim() || 'Custom hub snapshot');
    setNewName('');
    setNewDesc('');
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(presets, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `signalhub-presets-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].id && parsed[0].name) {
        onImportPresets(parsed as HubPreset[]);
        setImportStatus(`Imported ${parsed.length} preset${parsed.length === 1 ? '' : 's'}.`);
      } else {
        setImportStatus('Invalid preset file format.');
      }
    } catch {
      setImportStatus('Could not parse JSON file.');
    }
    e.target.value = '';
  };

  const handleImportRigFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseRigBundle(text);
      if (parsed.ok) {
        onImportRigBundle(parsed.bundle);
        setRigStatus(`Imported rig "${parsed.bundle.rigName}" (presets, plugins, BruteSeq & KICK config).`);
      } else {
        setRigStatus(parsed.error);
      }
    } catch {
      setRigStatus('Could not read rig bundle file.');
    }
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Manage MIDI hub presets and rig backup"
    >
      <div className="w-full max-w-2xl bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between gap-4 border-b border-[#272C38]">
          <div>
            <h2 className="text-base font-semibold text-[#E8ECF2]">
              {modalTab === 'snapshots'
                ? 'Presets and Snapshots'
                : modalTab === 'kick'
                  ? 'Full Rig Backup & KICK Sync'
                  : 'Behringer KICK Guide'}
            </h2>
            <p className="text-xs text-[#8C96A8] mt-0.5">
              {modalTab === 'snapshots'
                ? 'Save routing modes, device parameters, clock settings, and trigger divisions.'
                : modalTab === 'kick'
                  ? 'Export a unified .shrig.json bundle for web backup or Behringer KICK (0700-AAM) SD card sync.'
                  : 'How every SignalHub feature maps onto the open-source Behringer KICK (0700-AAM) hardware.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close presets dialog"
            className="p-2 rounded-md text-[#8C96A8] hover:text-[#E8ECF2] hover:bg-[#1B1F29] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-6 pt-3 pb-2.5 border-b border-[#272C38] bg-[#12151C] flex items-center gap-1">
          <button
            type="button"
            onClick={() => setModalTab('snapshots')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap transition-colors ${
              modalTab === 'snapshots'
                ? 'bg-[#F59E0B] text-[#0F1115] font-semibold'
                : 'text-[#8C96A8] hover:text-[#E8ECF2] hover:bg-[#1B1F29]'
            }`}
          >
            Snapshots
          </button>
          <button
            type="button"
            onClick={() => setModalTab('kick')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap transition-colors ${
              modalTab === 'kick'
                ? 'bg-[#38BDF8] text-[#0F1115] font-semibold'
                : 'text-[#8C96A8] hover:text-[#E8ECF2] hover:bg-[#1B1F29]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            Rig & KICK Sync
          </button>
          <button
            type="button"
            onClick={() => setModalTab('guide')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap transition-colors ${
              modalTab === 'guide'
                ? 'bg-[#22C55E] text-[#0F1115] font-semibold'
                : 'text-[#8C96A8] hover:text-[#E8ECF2] hover:bg-[#1B1F29]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            KICK Guide
          </button>
        </div>

        {modalTab === 'snapshots' ? (
        <>
        {/* Save current state as new preset */}
        <form onSubmit={handleCreate} className="px-6 py-4 border-b border-[#272C38] bg-[#12151C]">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New preset name"
              className="sm:col-span-5 h-9 px-3 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] placeholder:text-[#6C7587]"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="sm:col-span-5 h-9 px-3 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] placeholder:text-[#6C7587]"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="sm:col-span-2 h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Save
            </button>
          </div>
        </form>

        {/* Preset list */}
        <div className="max-h-[340px] overflow-y-auto divide-y divide-[#272C38]">
          {presets.map((preset) => {
            const isActive = preset.id === activePresetId;
            const isEditing = editingId === preset.id;
            return (
              <div
                key={preset.id}
                className={`px-6 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                  isActive ? 'bg-[#1B1F29]/80' : 'hover:bg-[#1B1F29]/40'
                }`}
              >
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editValue.trim()) {
                            onRenamePreset(preset.id, editValue.trim());
                            setEditingId(null);
                          }
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        className="h-8 px-2.5 text-xs bg-[#0F1115] border border-[#F59E0B] rounded text-[#E8ECF2]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (editValue.trim()) onRenamePreset(preset.id, editValue.trim());
                          setEditingId(null);
                        }}
                        className="p-1.5 text-[#22C55E] hover:bg-[#222734] rounded cursor-pointer"
                        aria-label="Confirm rename"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPreset(preset.id);
                            onClose();
                          }}
                          className="text-sm font-semibold text-[#E8ECF2] hover:text-[#F59E0B] text-left truncate cursor-pointer"
                        >
                          {preset.name}
                        </button>
                        {isActive && (
                          <span className="text-[11px] font-medium text-[#F59E0B]">Active</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#8C96A8] mt-0.5 truncate">
                        <span>{preset.routingMode.charAt(0).toUpperCase() + preset.routingMode.slice(1)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{preset.clock.bpm} BPM</span>
                        <span aria-hidden="true">·</span>
                        <span>{preset.triggerLanes.length} lanes</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{preset.description}</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(preset.id);
                      setEditValue(preset.name);
                    }}
                    className="px-2.5 py-1.5 text-xs text-[#9AA3B2] hover:text-[#E8ECF2] hover:bg-[#222734] rounded cursor-pointer"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicatePreset(preset.id)}
                    title="Duplicate preset"
                    aria-label={`Duplicate ${preset.name}`}
                    className="p-1.5 text-[#9AA3B2] hover:text-[#E8ECF2] hover:bg-[#222734] rounded cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePreset(preset.id)}
                    disabled={presets.length <= 1}
                    title="Delete preset"
                    aria-label={`Delete ${preset.name}`}
                    className="p-1.5 text-[#9AA3B2] hover:text-[#EF4444] hover:bg-[#222734] rounded disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer import/export */}
        <div className="px-6 py-3.5 border-t border-[#272C38] flex flex-wrap items-center justify-between gap-3 bg-[#12151C]">
          <div className="text-xs text-[#8C96A8]">
            {importStatus ?? 'Stored locally in your browser. Export JSON to share or back up.'}
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        </div>
        </>
        ) : (
        <div className="max-h-[470px] overflow-y-auto divide-y divide-[#272C38]">
          {/* Bundle Summary + Export/Import */}
          <div className="px-6 py-4 bg-[#12151C] space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#8C96A8]">
              <span className="text-[#E8ECF2] font-medium">Bundle Contents</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{presets.length} presets</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{pluginCount} plugins</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{ruleCount} device maps</span>
              <span aria-hidden="true">·</span>
              <span>BruteSeq + CC Lanes + Songs</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={rigFileRef}
                type="file"
                accept="application/json,.shrig.json,.json"
                onChange={handleImportRigFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={onExportRigBundle}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export .shrig.json
              </button>
              <button
                type="button"
                onClick={() => rigFileRef.current?.click()}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import .shrig.json
              </button>
              <button
                type="button"
                onClick={onExportKickHeader}
                title="Download ready-to-compile C++20 header for MusicTribeOpenSource/0700-AAM (JUCE / AudIO)"
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#FBBF24] bg-[#1B1F29] border border-[#F59E0B]/40 hover:bg-[#F59E0B]/15 rounded-md cursor-pointer whitespace-nowrap"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                Export C++ Header (.h)
              </button>
            </div>
            {rigStatus && <div className="text-xs text-[#22C55E]">{rigStatus}</div>}
          </div>

          {/* KICK Default Surface Behavior */}
          <div className="px-6 py-4 space-y-3">
            <div className="text-xs font-semibold text-[#E8ECF2]">KICK Pad & Strip Defaults</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] text-[#8C96A8]">Default 16-Pad Mode</span>
                <select
                  value={kickConfig.defaultPadMode}
                  onChange={(e) =>
                    onUpdateKickConfig({
                      ...kickConfig,
                      defaultPadMode: e.target.value as KickPadMode,
                    })
                  }
                  className="w-full h-8 px-2.5 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] outline-none focus:border-[#38BDF8]"
                >
                  <option value="liveNotes">Live Note Trigger (velocity + scale)</option>
                  <option value="stepEdit">Step Edit (toggle steps 1–16)</option>
                  <option value="bankLaunch">Bank / Scene Launch (8 banks)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[#8C96A8]">Touch Strip Assignment</span>
                <select
                  value={kickConfig.touchStripRole}
                  onChange={(e) =>
                    onUpdateKickConfig({
                      ...kickConfig,
                      touchStripRole: e.target.value as KickTouchStripRole,
                    })
                  }
                  className="w-full h-8 px-2.5 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] outline-none focus:border-[#38BDF8]"
                >
                  <option value="modWheel">Mod Wheel (CC 1)</option>
                  <option value="pitchBend">Pitch Bend</option>
                  <option value="cutoffMacro">Filter Cutoff Macro (CC 74)</option>
                  <option value="velocityScale">Live Velocity Scale</option>
                </select>
              </label>
            </div>
          </div>

          {/* 4 Rotary Knobs */}
          <div className="px-6 py-4 space-y-2.5">
            <div className="text-xs font-semibold text-[#E8ECF2]">4 Rotary Knobs (Synth Voice Page)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {kickConfig.knobs.map((k, idx) => (
                <div key={k.knob} className="space-y-1 bg-[#0F1115] border border-[#272C38] rounded-md p-2">
                  <div className="flex items-center justify-between text-[11px] text-[#8C96A8]">
                    <span>Knob {k.knob}</span>
                    <span className="font-mono text-[#38BDF8] tabular-nums">CC {k.cc}</span>
                  </div>
                  <input
                    type="text"
                    value={k.label}
                    onChange={(e) => {
                      const next = kickConfig.knobs.slice();
                      next[idx] = { ...k, label: e.target.value };
                      onUpdateKickConfig({ ...kickConfig, knobs: next });
                    }}
                    aria-label={`Knob ${k.knob} label`}
                    className="w-full h-7 px-2 text-[11px] bg-[#151820] border border-[#272C38] rounded text-[#E8ECF2] outline-none focus:border-[#38BDF8]"
                  />
                  <input
                    type="number"
                    min={0}
                    max={127}
                    value={k.cc}
                    onChange={(e) => {
                      const cc = Math.max(0, Math.min(127, Number(e.target.value) || 0));
                      const next = kickConfig.knobs.slice();
                      next[idx] = { ...k, cc };
                      onUpdateKickConfig({ ...kickConfig, knobs: next });
                    }}
                    aria-label={`Knob ${k.knob} CC number`}
                    className="w-full h-7 px-2 font-mono text-[11px] tabular-nums bg-[#151820] border border-[#272C38] rounded text-[#CBD5E1] outline-none focus:border-[#38BDF8]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 4 CV / Gate Jacks */}
          <div className="px-6 py-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#E8ECF2]">4 CV / Gate Jack Assignments</div>
              <span className="text-[11px] text-[#8C96A8]">SD path: /SignalHub/Rigs/</span>
            </div>
            <div className="space-y-2">
              {kickConfig.jacks.map((jack, idx) => (
                <div
                  key={jack.id}
                  className="grid grid-cols-12 items-center gap-2 bg-[#0F1115] border border-[#272C38] rounded-md px-3 py-2"
                >
                  <span className="col-span-2 font-mono text-xs font-semibold text-[#F59E0B]">
                    {jack.label}
                  </span>
                  <select
                    value={jack.role}
                    onChange={(e) => {
                      const next = kickConfig.jacks.slice();
                      next[idx] = { ...jack, role: e.target.value as KickCvGateRole };
                      onUpdateKickConfig({ ...kickConfig, jacks: next });
                    }}
                    aria-label={`${jack.label} role`}
                    className="col-span-5 h-7 px-2 text-[11px] bg-[#151820] border border-[#272C38] rounded text-[#E8ECF2] outline-none focus:border-[#38BDF8]"
                  >
                    {(Object.keys(KICK_CV_ROLE_LABELS) as KickCvGateRole[]).map((role) => (
                      <option key={role} value={role}>
                        {KICK_CV_ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={jack.range}
                    onChange={(e) => {
                      const next = kickConfig.jacks.slice();
                      next[idx] = { ...jack, range: e.target.value as KickCvRange };
                      onUpdateKickConfig({ ...kickConfig, jacks: next });
                    }}
                    aria-label={`${jack.label} voltage range`}
                    className="col-span-3 h-7 px-1.5 font-mono text-[11px] bg-[#151820] border border-[#272C38] rounded text-[#CBD5E1] outline-none focus:border-[#38BDF8]"
                  >
                    {(Object.keys(KICK_CV_RANGE_LABELS) as KickCvRange[]).map((range) => (
                      <option key={range} value={range}>
                        {KICK_CV_RANGE_LABELS[range]}
                      </option>
                    ))}
                  </select>
                  <div className="col-span-2 flex items-center gap-1 justify-end">
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={jack.slewMs}
                      onChange={(e) => {
                        const slewMs = Math.max(0, Math.min(200, Number(e.target.value) || 0));
                        const next = kickConfig.jacks.slice();
                        next[idx] = { ...jack, slewMs };
                        onUpdateKickConfig({ ...kickConfig, jacks: next });
                      }}
                      title="CV slew/glide time in milliseconds"
                      aria-label={`${jack.label} slew milliseconds`}
                      className="w-12 h-7 px-1.5 text-right font-mono text-[11px] tabular-nums bg-[#151820] border border-[#272C38] rounded text-[#CBD5E1] outline-none focus:border-[#38BDF8]"
                    />
                    <span className="text-[10px] text-[#8C96A8]">ms</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 8 CV Inputs */}
          <div className="px-6 py-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#E8ECF2]">8 CV Inputs (Eurorack → MIDI & BruteSeq)</div>
              <span className="text-[11px] text-[#8C96A8]">Negative % inverts CV</span>
            </div>
            <div className="space-y-2">
              {kickConfig.cvInputs.map((cvIn, idx) => (
                <div
                  key={cvIn.id}
                  className="grid grid-cols-12 items-center gap-2 bg-[#0F1115] border border-[#272C38] rounded-md px-3 py-2"
                >
                  <span className="col-span-2 font-mono text-xs font-semibold text-[#38BDF8]">
                    {cvIn.label}
                  </span>
                  <select
                    value={cvIn.target}
                    onChange={(e) => {
                      const next = kickConfig.cvInputs.slice();
                      next[idx] = { ...cvIn, target: e.target.value as KickCvInputTarget };
                      onUpdateKickConfig({ ...kickConfig, cvInputs: next });
                    }}
                    aria-label={`${cvIn.label} target`}
                    className="col-span-4 h-7 px-2 text-[11px] bg-[#151820] border border-[#272C38] rounded text-[#E8ECF2] outline-none focus:border-[#38BDF8]"
                  >
                    {(Object.keys(KICK_CV_INPUT_TARGET_LABELS) as KickCvInputTarget[]).map(
                      (target) => (
                        <option key={target} value={target}>
                          {KICK_CV_INPUT_TARGET_LABELS[target]}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    value={cvIn.range}
                    onChange={(e) => {
                      const next = kickConfig.cvInputs.slice();
                      next[idx] = { ...cvIn, range: e.target.value as KickCvRange };
                      onUpdateKickConfig({ ...kickConfig, cvInputs: next });
                    }}
                    aria-label={`${cvIn.label} voltage range`}
                    className="col-span-2 h-7 px-1 font-mono text-[10px] bg-[#151820] border border-[#272C38] rounded text-[#CBD5E1] outline-none focus:border-[#38BDF8]"
                  >
                    {(Object.keys(KICK_CV_RANGE_LABELS) as KickCvRange[]).map((range) => (
                      <option key={range} value={range}>
                        {KICK_CV_RANGE_LABELS[range]}
                      </option>
                    ))}
                  </select>
                  <div className="col-span-2 flex items-center gap-1 justify-end">
                    <input
                      type="number"
                      min={-100}
                      max={100}
                      value={cvIn.attenuationPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        const attenuationPct = Number.isFinite(val)
                          ? Math.max(-100, Math.min(100, Math.round(val)))
                          : 0;
                        const next = kickConfig.cvInputs.slice();
                        next[idx] = { ...cvIn, attenuationPct };
                        onUpdateKickConfig({ ...kickConfig, cvInputs: next });
                      }}
                      title="Scale / polarity (-100% to +100%)"
                      aria-label={`${cvIn.label} attenuation percent`}
                      className="w-12 h-7 px-1 text-right font-mono text-[11px] tabular-nums bg-[#151820] border border-[#272C38] rounded text-[#CBD5E1] outline-none focus:border-[#38BDF8]"
                    />
                    <span className="text-[10px] text-[#8C96A8]">%</span>
                  </div>
                  <select
                    value={cvIn.channelOverride ?? ''}
                    onChange={(e) => {
                      const next = kickConfig.cvInputs.slice();
                      next[idx] = {
                        ...cvIn,
                        channelOverride: e.target.value === '' ? null : Number(e.target.value),
                      };
                      onUpdateKickConfig({ ...kickConfig, cvInputs: next });
                    }}
                    aria-label={`${cvIn.label} MIDI channel`}
                    className="col-span-2 h-7 px-1 font-mono text-[10px] bg-[#151820] border border-[#272C38] rounded text-[#CBD5E1] outline-none focus:border-[#F59E0B]"
                  >
                    <option value="">Follow</option>
                    {Array.from({ length: 16 }, (_, i) => i + 1).map((ch) => (
                      <option key={ch} value={ch}>
                        Ch {ch}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
        )}

        {modalTab === 'guide' && (() => {
          const snap = onGetRigSnapshot();
          return (
          <div className="max-h-[470px] overflow-y-auto divide-y divide-[#272C38]">
            {/* Live Rig Snapshot Stamp (Mismatch Guard) */}
            <div className="px-6 py-3.5 bg-[#0F1115] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E8ECF2]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Live Rig Snapshot Stamp</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopySnippet('snap-id', snap.snapshotId)}
                  className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-mono tabular-nums font-medium text-[#22C55E] bg-[#151820] border border-[#22C55E]/40 hover:bg-[#22C55E]/15 rounded-md cursor-pointer whitespace-nowrap"
                >
                  {copiedId === 'snap-id' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedId === 'snap-id' ? 'Copied ID' : `ID #${snap.snapshotId}`}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#9AA3B2]">
                <span className="text-[#E8ECF2] font-medium">{snap.sequenceName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{snap.seqLen} steps / {snap.activeSteps} active</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{snap.bpm} BPM</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Ch {snap.channel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#38BDF8]">
                  MIDI {connectedMidiInCount} In / {connectedMidiOutCount} Out
                </span>
              </div>
              {!snap.hasStoredSequence && (
                <p className="text-[11px] text-[#F59E0B]">
                  No saved BruteSeq sequence detected in this window—export from the same desktop app holding your real pattern so Snapshot IDs match.
                </p>
              )}
              <p className="text-[10px] text-[#64748B]">
                Stamped into every header, check tool, and Copilot prompt so mismatched desktop vs. preview exports are caught immediately.
              </p>
            </div>

            {/* Download & Link Kit */}
            <div className="px-6 py-4 bg-[#12151C] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#E8ECF2]">Download & Link Kit</div>
                <a
                  href={SIGNALHUB_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#38BDF8] hover:text-[#7DD3FC]"
                >
                  Open Standalone App
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onExportKickGuide}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#22C55E] hover:bg-[#4ADE80] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Setup Guide (.md)
                </button>
                <button
                  type="button"
                  onClick={onExportKickLinkHtml}
                  title="Clickable HTML launcher file pointing to the published SignalHub MIDI app"
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                  App Link (.html)
                </button>
                <button
                  type="button"
                  onClick={onExportKickLinkUrl}
                  title="Windows desktop internet shortcut (.url)"
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#F59E0B]" />
                  Shortcut (.url)
                </button>
                <button
                  type="button"
                  onClick={onExportRigBundle}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#7DD3FC] bg-[#1B1F29] border border-[#38BDF8]/40 hover:bg-[#38BDF8]/15 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Rig (.shrig.json)
                </button>
                <button
                  type="button"
                  onClick={onExportKickHeader}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#FBBF24] bg-[#1B1F29] border border-[#F59E0B]/40 hover:bg-[#F59E0B]/15 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Header (.h)
                </button>
                <button
                  type="button"
                  onClick={() => handleCopySnippet('app-url', SIGNALHUB_APP_URL)}
                  className="h-8 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#9AA3B2] bg-[#0F1115] border border-[#272C38] hover:text-[#E8ECF2] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {copiedId === 'app-url' ? <Check className="w-3 h-3 text-[#22C55E]" /> : <Copy className="w-3 h-3" />}
                  {copiedId === 'app-url' ? 'Copied' : 'Copy URL'}
                </button>
              </div>
              <div className="font-mono text-[10px] text-[#64748B] truncate">{SIGNALHUB_APP_URL}</div>
            </div>

            {/* Copilot Integration Kit (Isolated 0700-AAM Adapter) */}
            <div className="px-6 py-4 bg-[#151820] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E8ECF2]">
                    <Terminal className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>Copilot Integration Kit</span>
                  </div>
                  <p className="text-[11px] text-[#8C96A8]">
                    Creates an isolated <span className="font-mono text-[#E8ECF2]">signalhub/</span> adapter and self-test inside <span className="font-mono text-[#E8ECF2]">0700-AAM</span> without touching upstream code.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPromptPreview((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#9AA3B2] hover:text-[#E8ECF2] bg-[#0F1115] border border-[#272C38] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {showPromptPreview ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  {showPromptPreview ? 'Hide prompt' : 'Preview prompt'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopySnippet('copilot-prompt', onGetCopilotPrompt())}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {copiedId === 'copilot-prompt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'copilot-prompt' ? 'Copied Prompt' : 'Copy Copilot Prompt'}
                </button>
                <button
                  type="button"
                  onClick={onExportCopilotPrompt}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#F59E0B]" />
                  Prompt (.md)
                </button>
                <button
                  type="button"
                  onClick={onExportKickAdapter}
                  title="Zero-dependency C++20 adapter wrapping signalhub_kick_rig.h"
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-[#22C55E]" />
                  Adapter (.h)
                </button>
                <button
                  type="button"
                  onClick={onExportKickCheck}
                  title="Standalone C++20 verification executable source"
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Check (.cpp)
                </button>
                <button
                  type="button"
                  onClick={onExportKickCMake}
                  title="Standalone CMakeLists file (save as signalhub/CMakeLists.txt)"
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#9AA3B2]" />
                  CMake (.txt)
                </button>
              </div>

              {showPromptPreview && (
                <pre className="max-h-52 overflow-auto bg-[#0F1115] border border-[#272C38] rounded-md p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1] whitespace-pre-wrap">
                  {onGetCopilotPrompt()}
                </pre>
              )}
            </div>

            {/* Live Kick/ UI Bridge Kit (Opt-In CMake Flag) */}
            <div className="px-6 py-4 bg-[#12151C] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E8ECF2]">
                    <GitBranch className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>Live Kick/ Bridge Kit (Opt-In)</span>
                  </div>
                  <p className="text-[11px] text-[#8C96A8]">
                    Wires <span className="font-mono text-[#E8ECF2]">signalhub/</span> into <span className="font-mono text-[#E8ECF2]">Kick/</span> behind <span className="font-mono text-[#7DD3FC]">-DSIGNALHUB_ENABLE_BRIDGE=ON</span> so upstream builds remain untouched when OFF.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBridgePreview((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#9AA3B2] hover:text-[#E8ECF2] bg-[#0F1115] border border-[#272C38] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {showBridgePreview ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  {showBridgePreview ? 'Hide prompt' : 'Preview prompt'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopySnippet('bridge-prompt', onGetCopilotBridgePrompt())}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {copiedId === 'bridge-prompt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'bridge-prompt' ? 'Copied Bridge Prompt' : 'Copy Bridge Prompt'}
                </button>
                <button
                  type="button"
                  onClick={onExportCopilotBridgePrompt}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Bridge Prompt (.md)
                </button>
                <button
                  type="button"
                  onClick={onExportKickBridge}
                  title="Header-only C++20 bridge (IKickHostCallbacks + KickUiBridge)"
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-[#22C55E]" />
                  Bridge (.h)
                </button>
              </div>

              {showBridgePreview && (
                <pre className="max-h-52 overflow-auto bg-[#0F1115] border border-[#272C38] rounded-md p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1] whitespace-pre-wrap">
                  {onGetCopilotBridgePrompt()}
                </pre>
              )}
            </div>

            {/* Intermediate Walkthrough */}
            <div className="px-6 py-4 space-y-3 text-xs text-[#9AA3B2]">
              <h3 className="font-semibold text-[#E8ECF2]">Step-by-Step: Desktop App → Behringer KICK (0700-AAM)</h3>

              <div className="space-y-2.5">
                <div className="bg-[#0F1115] border border-[#272C38] rounded-md p-3 space-y-1">
                  <div className="font-semibold text-[#E8ECF2]">1. Export your rig files above</div>
                  <p>
                    Download <span className="font-mono text-[#7DD3FC]">.shrig.json</span> (full studio backup for{' '}
                    <span className="font-mono text-[#E8ECF2]">/SignalHub/Rigs/</span>),{' '}
                    <span className="font-mono text-[#FBBF24]">signalhub_kick_rig.h</span> (C++20 header), and{' '}
                    <span className="font-mono text-[#E8ECF2]">SignalHub-MIDI-App.html</span> (clickable launcher for
                    your repo).
                  </p>
                </div>

                <div className="bg-[#0F1115] border border-[#272C38] rounded-md p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#E8ECF2]">2. Clone MusicTribeOpenSource/0700-AAM</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopySnippet('clone', 'git clone https://github.com/MusicTribeOpenSource/0700-AAM.git\ncd 0700-AAM')
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] bg-[#151820] border border-[#272C38] rounded text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      {copiedId === 'clone' ? <Check className="w-3 h-3 text-[#22C55E]" /> : <Copy className="w-3 h-3" />}
                      {copiedId === 'clone' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="bg-[#151820] border border-[#232833] rounded p-2 font-mono text-[11px] text-[#7DD3FC] overflow-x-auto">
{`git clone https://github.com/MusicTribeOpenSource/0700-AAM.git
cd 0700-AAM`}
                  </pre>
                  <p className="text-[11px] text-[#8C96A8]">
                    Layers: <span className="font-mono text-[#E8ECF2]">Kick/</span> (JUCE UI) ·{' '}
                    <span className="font-mono text-[#E8ECF2]">AudIO/</span> (audio engine) ·{' '}
                    <span className="font-mono text-[#E8ECF2]">ComProtocol/</span> (pads, knobs, strip, LEDs) ·{' '}
                    <span className="font-mono text-[#E8ECF2]">Linux/</span> (Buildroot image).
                  </p>
                </div>

                <div className="bg-[#0F1115] border border-[#272C38] rounded-md p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#E8ECF2]">3. Include signalhub_kick_rig.h inside Kick/</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopySnippet(
                          'cpp',
                          `#include "signalhub_kick_rig.h"\n\nusing namespace signalhub::kick;\nsetBpm(kDefaultBpm);\nsetSequenceLength(kSequenceLength);\nsetWriteArmed(!kWriteDefaultOff); // Keep Write OFF by default\nsetPadMode(kDefaultPadMode);`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] bg-[#151820] border border-[#272C38] rounded text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      {copiedId === 'cpp' ? <Check className="w-3 h-3 text-[#22C55E]" /> : <Copy className="w-3 h-3" />}
                      {copiedId === 'cpp' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="bg-[#151820] border border-[#232833] rounded p-2 font-mono text-[11px] text-[#E8ECF2] overflow-x-auto">
{`#include "signalhub_kick_rig.h"

using namespace signalhub::kick;
setBpm(kDefaultBpm);
setSequenceLength(kSequenceLength);
setWriteArmed(!kWriteDefaultOff); // Keep Write OFF by default
setPadMode(kDefaultPadMode);`}
                  </pre>
                  <p className="text-[11px] text-[#8C96A8]">
                    Then loop <span className="font-mono text-[#E8ECF2]">kKnobBindings</span>,{' '}
                    <span className="font-mono text-[#F59E0B]">kCvGateJacks</span>, and{' '}
                    <span className="font-mono text-[#38BDF8]">kCvInputs</span> to wire all 4 knobs, 4 CV/Gate outs,
                    and 8 CV inputs.
                  </p>
                </div>

                <div className="bg-[#0F1115] border border-[#272C38] rounded-md p-3 space-y-1">
                  <div className="font-semibold text-[#E8ECF2]">4. Preserve safety rules & test desktop JUCE first</div>
                  <p>
                    Keep the 60ms mirror-port dedup, <span className="text-[#FCA5A5]">Write OFF default</span>, and
                    All-Notes-Off + Gate LOW on Stop/Panic. Verify playback as a desktop JUCE build before building a
                    Linux Buildroot SD image. Copy <span className="font-mono text-[#7DD3FC]">.shrig.json</span> to{' '}
                    <span className="font-mono text-[#E8ECF2]">/SignalHub/Rigs/</span>.
                  </p>
                </div>
              </div>
            </div>

            {/* Live I/O Summary */}
            <div className="px-6 py-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-[#E8ECF2]">Live Hardware I/O Map</h3>
              <div className="space-y-1.5 text-[11px]">
                <div className="font-mono text-[#F59E0B]">4 CV / Gate Outputs</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {kickConfig.jacks.map((j) => (
                    <div key={j.id} className="bg-[#0F1115] border border-[#272C38] rounded px-2.5 py-2">
                      <div className="font-mono font-semibold text-[#E8ECF2]">{j.label}</div>
                      <div className="text-[#8C96A8] truncate">{KICK_CV_ROLE_LABELS[j.role]}</div>
                      <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                        {KICK_CV_RANGE_LABELS[j.range]} · {j.slewMs}ms
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-2 text-[11px]">
                <div className="font-mono text-[#38BDF8]">8 CV Inputs (Modulation → MIDI & BruteSeq)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {kickConfig.cvInputs.map((c) => (
                    <div key={c.id} className="bg-[#0F1115] border border-[#272C38] rounded px-2.5 py-2">
                      <div className="font-mono font-semibold text-[#E8ECF2]">{c.label}</div>
                      <div className="text-[#8C96A8] truncate">{KICK_CV_INPUT_TARGET_LABELS[c.target]}</div>
                      <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                        {KICK_CV_RANGE_LABELS[c.range]} · {c.attenuationPct}% ·{' '}
                        {c.channelOverride ? `Ch ${c.channelOverride}` : 'Follow'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Honest Fit & Next Upgrades */}
            <div className="px-6 py-4 space-y-2.5 text-xs text-[#9AA3B2]">
              <h3 className="font-semibold text-[#E8ECF2]">Why It Fits & What We Recommend Next</h3>
              <p className="leading-relaxed">
                SignalHub already solves the hardest day-one standalone groovebox ergonomics—mirror-port dedup, loopback
                guard, <span className="text-[#E8ECF2]">Local Control OFF</span> on patch change, Write OFF safety, 128-step
                CC + Euclidean sequencing, 12 distinct voices, and full rig export.
              </p>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  <span className="text-[#E8ECF2] font-medium">16-Pad & 8-CV-In Live Simulator Tab</span> — test pads,
                  Knobs 1–4, Touch Strip, and all 8 CV inputs against your real synths right now before flashing firmware.
                </li>
                <li>
                  <span className="text-[#E8ECF2] font-medium">Direct USB SysEx Sync</span> — push/pull{' '}
                  <span className="font-mono">.shrig.json</span> over USB-C without removing the SD card.
                </li>
                <li>
                  <span className="text-[#E8ECF2] font-medium">Community Rig Sharing Format</span> — add author, tags,
                  BPM, and gear-list previews for sharing rigs on GitHub and Music Tribe communities.
                </li>
              </ol>
              <p className="text-[11px] text-[#8C96A8] pt-1">
                License note: <span className="font-mono">Kick/</span>, <span className="font-mono">AudIO/</span>, and{' '}
                <span className="font-mono">ComProtocol/</span> use <span className="text-[#E8ECF2]">AGPL-3.0-or-later</span>;
                keep public custom firmware source open under compatible terms.
              </p>
            </div>
          </div>
          );
        })()}
      </div>
    </div>
  );
};
