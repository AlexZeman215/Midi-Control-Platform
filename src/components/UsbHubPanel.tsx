import React from 'react';
import { Usb, RefreshCw, Plus, Trash2, Link2 } from 'lucide-react';
import { MidiPortDevice, UsbDeviceRecord } from '../types/midi';
import { VIRTUAL_DEVICE_TEMPLATES } from '../data/presets';

interface UsbHubPanelProps {
  usbDevices: UsbDeviceRecord[];
  allMidiPorts: MidiPortDevice[];
  usbSupported: boolean;
  usbError: string | null;
  onScanUsb: () => void;
  onAuthorizeUsbDevice: () => void;
  onAddVirtualUsb: (templateKey: string) => void;
  onUpdateUsbDevice: (id: string, patch: Partial<UsbDeviceRecord>) => void;
  onRemoveUsbDevice: (id: string) => void;
  onPingUsbDevice: (device: UsbDeviceRecord) => void;
}

export const UsbHubPanel: React.FC<UsbHubPanelProps> = ({
  usbDevices,
  allMidiPorts,
  usbSupported,
  usbError,
  onScanUsb,
  onAuthorizeUsbDevice,
  onAddVirtualUsb,
  onUpdateUsbDevice,
  onRemoveUsbDevice,
  onPingUsbDevice,
}) => {
  return (
    <div className="space-y-6">
      <section className="px-5 py-4 bg-[#151820] border border-[#272C38] rounded-lg flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#E8ECF2]">USB Device Hub</h2>
          <p className="text-xs text-[#8C96A8] mt-0.5">
            Inspect USB controllers, pair them with MIDI ports, and bind app bridge names for automatic single-device pairing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onScanUsb}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Bus
          </button>
          <button
            type="button"
            onClick={onAuthorizeUsbDevice}
            disabled={!usbSupported}
            className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-45 rounded-md cursor-pointer"
          >
            <Usb className="w-3.5 h-3.5" />
            Connect USB Device
          </button>
        </div>
      </section>

      {!usbSupported && (
        <div className="px-5 py-3 bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-lg text-xs text-[#FCD34D]">
          Direct WebUSB access is unavailable in this browser or context (Chrome or Edge over HTTPS is required). You can still detect USB MIDI devices automatically through the Hub tab, or mount virtual USB entries below.
        </div>
      )}

      {usbError && (
        <div className="px-5 py-3 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg text-xs text-[#FCA5A5]">
          {usbError}
        </div>
      )}

      {/* USB Device Table */}
      <section className="bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
        {usbDevices.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="w-10 h-10 mx-auto rounded-md bg-[#1B1F29] border border-[#272C38] flex items-center justify-center text-[#8C96A8]">
              <Usb className="w-5 h-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-[#E8ECF2]">
              No USB devices authorized yet
            </h3>
            <p className="mt-1 text-xs text-[#8C96A8] max-w-md mx-auto">
              Click Connect USB Device to grant direct browser access to a class-compliant USB controller, hub, or audio/MIDI interface.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {VIRTUAL_DEVICE_TEMPLATES.slice(0, 3).map((tpl) => (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => onAddVirtualUsb(tpl.key)}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Mount {tpl.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#272C38] bg-[#12151C] text-xs font-medium text-[#8C96A8]">
                  <th className="px-5 py-3">Device</th>
                  <th className="px-4 py-3">VID:PID</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">App Bridge Alias</th>
                  <th className="px-4 py-3">Paired MIDI Port</th>
                  <th className="px-4 py-3 text-center">Auto-Pair</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#272C38] text-xs">
                {usbDevices.map((dev) => (
                  <tr key={dev.id} className="hover:bg-[#1B1F29]/40 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#E8ECF2]">{dev.productName}</div>
                      <div className="text-[#8C96A8] mt-0.5">
                        {dev.manufacturerName} · {dev.isSimulated ? 'Virtual' : 'Hardware'} · {dev.serialNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[#E8ECF2] tabular-nums whitespace-nowrap">
                      {dev.vendorHex}:{dev.productHex}
                    </td>
                    <td className="px-4 py-3.5 text-[#9AA3B2] whitespace-nowrap">
                      {dev.deviceClassLabel}
                    </td>
                    <td className="px-4 py-3.5">
                      <input
                        type="text"
                        value={dev.appBridgeLabel}
                        onChange={(e) =>
                          onUpdateUsbDevice(dev.id, { appBridgeLabel: e.target.value })
                        }
                        aria-label={`App bridge alias for ${dev.productName}`}
                        className="h-8 w-36 px-2.5 text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] focus:border-[#F59E0B]"
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        value={dev.pairedMidiPortId ?? ''}
                        onChange={(e) =>
                          onUpdateUsbDevice(dev.id, {
                            pairedMidiPortId: e.target.value || null,
                          })
                        }
                        aria-label={`Paired MIDI port for ${dev.productName}`}
                        className="h-8 w-44 px-2 text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                      >
                        <option value="">Unpaired</option>
                        {allMidiPorts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.direction.toUpperCase()} — {p.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <input
                        type="checkbox"
                        checked={dev.autoConnect}
                        onChange={(e) =>
                          onUpdateUsbDevice(dev.id, { autoConnect: e.target.checked })
                        }
                        aria-label={`Auto-pair ${dev.productName}`}
                        className="accent-[#F59E0B] w-4 h-4 cursor-pointer"
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPingUsbDevice(dev)}
                          className="h-8 px-2.5 inline-flex items-center gap-1 text-xs text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:border-[#F59E0B] rounded cursor-pointer"
                        >
                          <Link2 className="w-3 h-3" />
                          Test
                        </button>
                        {dev.isSimulated && (
                          <button
                            type="button"
                            onClick={() => onRemoveUsbDevice(dev.id)}
                            aria-label={`Remove ${dev.productName}`}
                            className="h-8 w-8 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#8C96A8] hover:text-[#EF4444] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Quick add virtual USB footer */}
        <div className="px-5 py-3.5 border-t border-[#272C38] bg-[#12151C] flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#8C96A8]">Mount virtual USB device</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {VIRTUAL_DEVICE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.key}
                type="button"
                onClick={() => onAddVirtualUsb(tpl.key)}
                className="h-7 px-2.5 inline-flex items-center gap-1 text-xs text-[#9AA3B2] hover:text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                {tpl.name}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
