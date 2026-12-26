import React, { useState } from 'react';
import { Link2, ArrowLeftRight, Unlink, ChevronDown } from 'lucide-react';
import { LinkGroup, LinkMode, MidiPortDevice } from '../types/midi';
import { LINK_GROUP_COLORS, LINK_MODE_OPTIONS, midiNoteToName } from '../data/presets';

interface BridgeBarProps {
  group: LinkGroup;
  inputs: MidiPortDevice[];
  outputs: MidiPortDevice[];
  onUpdateGroup: (groupId: LinkGroup['id'], patch: Partial<LinkGroup>) => void;
  onUnlinkGroup: (groupId: LinkGroup['id']) => void;
}

export const BridgeBar: React.FC<BridgeBarProps> = ({
  group,
  inputs,
  outputs,
  onUpdateGroup,
  onUnlinkGroup,
}) => {
  const [expanded, setExpanded] = useState(false);
  const meta = LINK_GROUP_COLORS[group.id];
  const memberNames = group.memberInputIds
    .map((id) => inputs.find((i) => i.id === id)?.name)
    .filter(Boolean) as string[];
  const modeMeta = LINK_MODE_OPTIONS.find((m) => m.id === group.mode) ?? LINK_MODE_OPTIONS[0];

  const swapPrimary = () => {
    if (group.memberInputIds.length < 2) return;
    const nextIdx =
      ((group.memberInputIds.indexOf(group.primaryInputId ?? '') + 1) %
        group.memberInputIds.length);
    onUpdateGroup(group.id, { primaryInputId: group.memberInputIds[nextIdx] });
  };

  const toggleSharedOutput = (outputId: string) => {
    const exists = group.sharedOutputIds.includes(outputId);
    const next = exists
      ? group.sharedOutputIds.filter((id) => id !== outputId)
      : [...group.sharedOutputIds, outputId];
    onUpdateGroup(group.id, { sharedOutputIds: next });
  };

  return (
    <div
      className={`rounded-lg border ${meta.borderClass} ${meta.bgSoftClass} overflow-hidden`}
    >
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs min-w-0">
          <Link2 className={`w-3.5 h-3.5 shrink-0 ${meta.textClass}`} />
          <span className={`font-semibold ${meta.textClass}`}>{meta.label} Bridge</span>
          <span aria-hidden="true" className="text-[#353C4D]">·</span>
          <span className="text-[#E8ECF2] font-medium truncate">
            {memberNames.length > 0 ? memberNames.join(' ↔ ') : 'No linked inputs'}
          </span>
          <span aria-hidden="true" className="text-[#353C4D]">·</span>
          <span className="font-mono text-[#9AA3B2]">
            {modeMeta.label}
            {group.mode === 'split' ? ` @ ${midiNoteToName(group.splitNote)}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label={`Relationship mode for ${meta.label}`}
            value={group.mode}
            onChange={(e) =>
              onUpdateGroup(group.id, { mode: e.target.value as LinkMode })
            }
            className="h-7 px-2 text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
          >
            {LINK_MODE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="h-7 px-2.5 inline-flex items-center gap-1 text-xs bg-[#151820] border border-[#272C38] hover:border-[#353C4D] rounded text-[#E8ECF2] cursor-pointer"
          >
            Options
            <ChevronDown className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onUnlinkGroup(group.id)}
            title="Unlink and return devices to independent webs"
            className="h-7 px-2.5 inline-flex items-center gap-1 text-xs bg-[#151820] border border-[#272C38] hover:border-[#EF4444]/60 hover:text-[#EF4444] rounded text-[#9AA3B2] cursor-pointer"
          >
            <Unlink className="w-3 h-3" />
            Unlink
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-4 py-3 border-t border-[#272C38] bg-[#12151C] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-[11px] font-medium text-[#8C96A8] mb-1">
              {modeMeta.label} Behavior
            </div>
            <p className="text-[#9AA3B2] leading-relaxed">{modeMeta.desc}</p>
            {group.mode === 'split' && (
              <label className="mt-2.5 flex items-center gap-2 text-[#E8ECF2]">
                <span>Split Note:</span>
                <select
                  value={group.splitNote}
                  onChange={(e) =>
                    onUpdateGroup(group.id, { splitNote: Number(e.target.value) })
                  }
                  className="h-7 px-2 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded cursor-pointer"
                >
                  {[36, 48, 52, 55, 60, 64, 67, 72].map((n) => (
                    <option key={n} value={n}>
                      {midiNoteToName(n)} ({n})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div>
            <div className="text-[11px] font-medium text-[#8C96A8] mb-1">
              Primary Leader Role
            </div>
            <div className="flex items-center gap-2">
              <span className="font-medium text-[#E8ECF2]">
                {inputs.find((i) => i.id === group.primaryInputId)?.name ??
                  memberNames[0] ??
                  'None'}
              </span>
              {group.memberInputIds.length >= 2 && (
                <button
                  type="button"
                  onClick={swapPrimary}
                  className="h-7 px-2 inline-flex items-center gap-1 text-[11px] bg-[#1B1F29] border border-[#272C38] hover:border-[#F59E0B] rounded text-[#9AA3B2] hover:text-[#E8ECF2] cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  Swap
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-[#6C7587]">
              Drives lower split zone, Clock Follow master, and primary Cross-Mod source.
            </p>
          </div>

          <div>
            <div className="text-[11px] font-medium text-[#8C96A8] mb-1">
              Shared Output Bus
            </div>
            <div className="flex flex-wrap gap-1.5">
              {outputs.map((out) => {
                const active = group.sharedOutputIds.includes(out.id);
                return (
                  <button
                    key={out.id}
                    type="button"
                    onClick={() => toggleSharedOutput(out.id)}
                    className={`h-7 px-2.5 text-[11px] rounded border cursor-pointer ${
                      active
                        ? 'bg-[#1B1F29] border-[#F59E0B]/60 text-[#E8ECF2]'
                        : 'bg-[#0F1115] border-[#272C38] text-[#8C96A8]'
                    }`}
                  >
                    {out.name}
                  </button>
                );
              })}
              {outputs.length === 0 && (
                <span className="text-[#6C7587]">No outputs connected</span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
