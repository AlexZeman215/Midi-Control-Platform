import React from 'react';
import { FileSpreadsheet, Power, RefreshCw } from 'lucide-react';
import { NavTab } from '../types/midi';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onScanDevices: () => void;
  onOpenInfoSheet: () => void;
  isScanning: boolean;
  poweredOn: boolean;
  standbyReason?: 'off' | 'tab' | 'background' | null;
  onTogglePower: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'hub', label: 'Hub' },
  { id: 'routing', label: 'Routing' },
  { id: 'sequencer', label: 'BruteSeq' },
  { id: 'triggers', label: 'Triggers' },
  { id: 'plugins', label: 'Plugins' },
  { id: 'usb', label: 'USB' },
  { id: 'monitor', label: 'Monitor' },
  { id: 'hum', label: 'Audio Clean' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onScanDevices,
  onOpenInfoSheet,
  isScanning,
  poweredOn,
  standbyReason = null,
  onTogglePower,
}) => {
  const isStandby = poweredOn && (standbyReason === 'tab' || standbyReason === 'background');

  return (
    <header className="w-full h-14 px-4 lg:px-8 flex items-center justify-between gap-4 lg:gap-6 bg-[#0F1115] border-b border-[#272C38]">
      {/* Zone 1: Wordmark + blue App Power button */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('hub')}
          className="text-[17px] font-semibold tracking-tight text-[#E8ECF2] whitespace-nowrap shrink-0 cursor-pointer hover:text-white transition-colors"
        >
          SignalHub
        </button>

        <button
          type="button"
          onClick={onTogglePower}
          aria-pressed={poweredOn}
          title={
            !poweredOn
              ? 'Power SignalHub ON (resume MIDI routing, clock, and audio)'
              : isStandby
                ? 'SignalHub is in standby — click to power completely OFF'
                : 'Power SignalHub OFF (completely suspend MIDI routing, clock, and audio)'
          }
          className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-[11px] font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            !poweredOn
              ? 'bg-[#151820] border-[#353C4D] text-[#6C7587] hover:border-[#38BDF8]/60 hover:text-[#38BDF8]'
              : isStandby
                ? 'bg-[#38BDF8]/10 border-[#38BDF8]/40 text-[#7DD3FC] hover:bg-[#38BDF8]/20'
                : 'bg-[#38BDF8]/18 border-[#38BDF8]/70 text-[#38BDF8] hover:bg-[#38BDF8]/28'
          }`}
        >
          <Power className="w-3.5 h-3.5" />
          <span className="font-mono uppercase">{!poweredOn ? 'OFF' : isStandby ? 'STBY' : 'ON'}</span>
        </button>
      </div>

      {/* Zone 2: Clean single-line navigation links */}
      <nav
        aria-label="Primary navigation"
        className="flex items-center gap-4 lg:gap-6 overflow-x-auto no-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'text-[#E8ECF2]'
                  : 'text-[#8C96A8] hover:text-[#E8ECF2]'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#F59E0B]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Sheet pop-out, Desktop Install & Scan */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenInfoSheet}
          title="Open transcribed MIDI Info Sheet"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#232836] border border-[#2F3646] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span className="hidden md:inline">MIDI Sheet</span>
        </button>

        <PWAInstallButton />

        <button
          type="button"
          onClick={onScanDevices}
          disabled={isScanning}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{isScanning ? 'Scanning' : 'Scan Devices'}</span>
          <span className="sm:hidden">{isScanning ? '...' : 'Scan'}</span>
        </button>
      </div>
    </header>
  );
};
