import { ArrowDown, ArrowUp, Info, X, CheckCircle, XCircle, AlertTriangle, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface Props {
    wsHeartbeat?: any | null;
    className?: string;
}

const formatBytes = (bytes?: number) => {
    if (typeof bytes !== 'number') return '--';
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
};

const formatKb = (kb?: number) => {
    if (typeof kb !== 'number') return '--';
    if (kb < 1024) return `${kb} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
};

const formatSpeed = (bps?: number) => {
    if (typeof bps !== 'number') return '--';
    if (bps < 1024) return `${Math.round(bps)} B/s`;
    const kb = bps / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB/s`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(2)} MB/s`;
    return `${(mb / 1024).toFixed(2)} GB/s`;
};

const shortenPath = (p: any, max = 65) => {
    if (p == null) return '';
    const s = String(p);
    if (s.length <= max) return s;
    // Show first 7 chars, ellipsis, then the final path component (basename).
    const parts = s.split('/');
    const base = parts.pop() || '';
    const prefix = s.slice(0, 7);
    // reserve space for prefix + '...'
    const remain = Math.max(0, max - (prefix.length + 3));
    const suffix = base.length > remain ? base.slice(-remain) : base;
    return `${prefix}...${suffix}`;
};

export default function SystemStatsCompact({ wsHeartbeat, className }: Props) {
    if (!wsHeartbeat) return null;

    const sys = wsHeartbeat.system;
    const file = wsHeartbeat.file;
    const net = wsHeartbeat.net;

    // Compute CPU usage percentages from cumulative CPU seconds provided by the server
    // server provides `cpu_user` and `cpu_sys` as cumulative seconds (ProcInfo_t.fCpuUser/fCpuSys)
    // We convert them to percent = (delta_cpu_seconds / delta_wall_seconds) * 100

    const prevRef = useRef<any>(null);
    const [cpuTotalPct, setCpuTotalPct] = useState<string>('--');
    const [cpuUserPct, setCpuUserPct] = useState<string>('--');
    const [cpuSysPct, setCpuSysPct] = useState<string>('--');
    const [coresUsed, setCoresUsed] = useState<string>('--');
    const [sampleDtMs, setSampleDtMs] = useState<number | null>(null);
    const [showFilesPopup, setShowFilesPopup] = useState<boolean>(false);
    const [showNetPopup, setShowNetPopup] = useState<boolean>(false);
    const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

    const copyToClipboard = async (text: string, idx: number) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedIdx(idx);
            window.setTimeout(() => setCopiedIdx(null), 2000);
        }
        catch (e) {
            // ignore
        }
    };

    useEffect(() => {
        const now = Date.now();
        const prev = prevRef.current;
        const curr = sys ?? {};

        if (prev && typeof prev.ts === 'number' && typeof curr?.cpu_total === 'number' && typeof prev.sys?.cpu_total === 'number') {
            let dtMs = now - prev.ts;
            let dt = dtMs / 1000.0; // seconds
            if (dt <= 0) {
                dt = 1.0;
                dtMs = 1000;
            }
            setSampleDtMs(dtMs);
            const deltaTotal = (curr.cpu_total ?? 0) - (prev.sys.cpu_total ?? 0);
            const deltaUser = (curr.cpu_user ?? 0) - (prev.sys.cpu_user ?? 0);
            const deltaSys = (curr.cpu_sys ?? 0) - (prev.sys.cpu_sys ?? 0);

            const totalPct = deltaTotal > 0 ? (deltaTotal / dt) * 100.0 : 0;
            const userPct = deltaUser > 0 ? (deltaUser / dt) * 100.0 : 0;
            const sysPct = deltaSys > 0 ? (deltaSys / dt) * 100.0 : 0;

            // Normalize by logical CPU count so percentages are in 0-100 range
            // Prefer server-provided `cpu_count` when available, otherwise fall back to browser info
            const numCpus = (typeof curr?.cpu_count === 'number' && curr.cpu_count > 0) ? curr.cpu_count :
                ((typeof navigator !== 'undefined' && (navigator as any).hardwareConcurrency) ? (navigator as any).hardwareConcurrency : 1);

            // Compute equivalent number of logical cores used (can be fractional): delta CPU-seconds / wall-seconds
            const coresUsedVal = deltaTotal > 0 ? (deltaTotal / dt) : 0;
            setCoresUsed(`${Math.min(coresUsedVal, numCpus).toFixed(1)}/${numCpus}`);
            const normTotal = totalPct / numCpus;
            const normUser = userPct / numCpus;
            const normSys = sysPct / numCpus;

            setCpuTotalPct(`${Math.min(normTotal, 100).toFixed(1)}%`);
            setCpuUserPct(`${Math.min(normUser, 100).toFixed(1)}%`);
            setCpuSysPct(`${Math.min(normSys, 100).toFixed(1)}%`);
        } else {
            // first sample or missing values
            setCpuTotalPct('--');
            setCpuUserPct('--');
            setCpuSysPct('--');
            setCoresUsed('--');
            setSampleDtMs(null);
        }

        prevRef.current = { ts: now, sys: curr };
    }, [wsHeartbeat]);

    const cpuTotal = cpuTotalPct;
    const cpuUser = cpuUserPct;
    const cpuSys = cpuSysPct;

    // Number of logical CPUs: prefer server-provided value if available, otherwise use browser info
    const numCpus = (typeof sys?.cpu_count === 'number' && sys.cpu_count > 0) ? sys.cpu_count :
        (typeof navigator !== 'undefined' && (navigator as any).hardwareConcurrency) ? (navigator as any).hardwareConcurrency : 1;
    const memRss = formatKb(sys?.mem_rss_kb);
    const memVsize = formatKb(sys?.mem_vsize_kb);

    const fileTotalRead = file?.counters?.totalRead;
    const fileTotalWritten = file?.counters?.totalWritten;
    const fileSpeedRead = file?.speed?.total_read_bps;
    const fileSpeedWrite = file?.speed?.total_write_bps;

    const netTotalRx = net?.counters?.total_rx;
    const netTotalTx = net?.counters?.total_tx;
    const netRxBps = net?.speed?.total_rx_bps;
    const netTxBps = net?.speed?.total_tx_bps;

    return (
        <div className={`${className ?? ''} mb-3 p-3 rounded bg-muted/20 border border-border/30 text-[12px] relative`}>
            
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <div className="flex items-center justify-between">
                        <p className="text-muted-foreground uppercase text-[11px] font-bold mb-1">CPU</p>
                        {sampleDtMs != null && (
                            <span className="text-[10px] text-muted-foreground/80">Δt {(sampleDtMs/1000).toFixed(3)}s</span>
                        )}
                    </div>
                    <div className="text-[11px] text-muted-foreground leading-tight">
                        <div>
                            <span className="uppercase text-[10px]">Cores</span>
                            <span className="ml-1 font-semibold text-foreground">{numCpus}
                                <span className="ml-2 text-[10px] text-muted-foreground/80">({coresUsed} used)</span>
                            </span>
                        </div>
                        <div className="mt-1">
                            <span className="uppercase text-[10px]">Total</span>
                            <span className="ml-1 font-semibold text-foreground">{cpuTotal}</span>
                        </div>
                        <div className="mt-1">
                            <span className="uppercase text-[10px]">User</span>
                            <span className="ml-1 font-semibold text-foreground">{cpuUser}</span>
                        </div>
                        <div className="mt-1">
                            <span className="uppercase text-[10px]">Sys</span>
                            <span className="ml-1 font-semibold text-foreground">{cpuSys}</span>
                        </div>
                    </div>
                </div>
                <div>
                    <p className="text-muted-foreground uppercase text-[11px] font-bold mb-1">Memory</p>
                    <div className="text-[11px] text-muted-foreground leading-tight">
                        <div>
                            <span className="uppercase text-[10px]">RSS</span>
                            <span className="ml-1 font-semibold text-foreground">{memRss}</span>
                        </div>
                        <div className="mt-1">
                            <span className="uppercase text-[10px]">VSize</span>
                            <span className="ml-1 font-semibold text-foreground">{memVsize}</span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-2 text-[11px] text-muted-foreground">
                <div>
                    <div className="flex items-center justify-between">
                        <p className="text-muted-foreground uppercase text-[11px] font-bold mb-1">Files</p>
                        <button
                            aria-label="Files details"
                            title="Files details"
                            onClick={() => setShowFilesPopup(s => !s)}
                            className="p-1 rounded hover:bg-muted/30"
                        >
                            <Info className="h-4 w-4 text-muted-foreground" />
                        </button>
                    </div>
                    <div className="font-semibold text-foreground">Sum: R {formatBytes(fileTotalRead)} · W {formatBytes(fileTotalWritten)}</div>
                    <div className="text-[11px] text-muted-foreground">Speed: R {formatSpeed(fileSpeedRead)} · W {formatSpeed(fileSpeedWrite)}</div>
                </div>
                <div>
                    <div className="flex items-center justify-between">
                        <p className="text-muted-foreground uppercase text-[11px] font-bold mb-1">Network</p>
                        <button
                            aria-label="Network interfaces"
                            title="Network interfaces"
                            onClick={() => setShowNetPopup(s => !s)}
                            className="p-1 rounded hover:bg-muted/30"
                        >
                            <Info className="h-4 w-4 text-muted-foreground" />
                        </button>
                    </div>
                    <div className="font-semibold text-foreground flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">Sum: <ArrowDown className="h-3 w-3 text-muted-foreground" />{formatBytes(netTotalRx)}</span>
                        <span className="inline-flex items-center gap-1"><ArrowUp className="h-3 w-3 text-muted-foreground" />{formatBytes(netTotalTx)}</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">Speed: <ArrowDown className="h-3 w-3 text-muted-foreground" />{formatSpeed(netRxBps)}</span>
                        <span className="inline-flex items-center gap-1"> <ArrowUp className="h-3 w-3 text-muted-foreground" />{formatSpeed(netTxBps)}</span>

                    </div>
                </div>
            </div>

            {/* Files popup */}
            {showFilesPopup && (
                <div style={{ width: 'min(480px, 100%)' }} className="absolute left-1/2 top-28 z-40 max-h-56 overflow-auto p-2 bg-background border border-border/50 rounded shadow-lg text-[11px] text-muted-foreground transform -translate-x-1/2">
                    <div className="mb-1 flex items-center justify-between">
                        <div className="font-semibold">Files</div>
                        <button onClick={() => setShowFilesPopup(false)} className="p-1 rounded hover:bg-muted/30"><X className="h-4 w-4" /></button>
                    </div>
                    {Array.isArray(file?.counters?.files) && file.counters.files.length > 0 ? (
                        <ul className="text-[11px] list-none ml-0 space-y-1">
                            {file.counters.files.map((f: any, i: number) => {
                                const name = f.name ?? f.path ?? f.filename ?? f;
                                const readBytes = f.bytesRead ?? f.read_bytes ?? f.read ?? f.total_read ?? f.rx ?? 0;
                                const writeBytes = f.bytesWritten ?? f.write_bytes ?? f.write ?? f.total_written ?? f.tx ?? 0;
                                const isOpen = f.isOpen ?? f.open ?? false;
                                const isZombie = f.isZombie ?? false;

                                // find per-file speed entry (if available)
                                let fileReadDisplay = formatBytes(readBytes);
                                let fileWriteDisplay = formatBytes(writeBytes);
                                const speedArr = Array.isArray(file?.speed?.files) ? file.speed.files : [];
                                const sp = speedArr.find((s: any) => s.name === name) ?? null;
                                const spReadBps = sp ? (sp.read_bps ?? sp.read_bps ?? 0) : 0;
                                const spWriteBps = sp ? (sp.write_bps ?? sp.write_bps ?? 0) : 0;
                                // if bytes are zero, show speeds prominently; otherwise show bytes and the speeds in muted text
                                const showSpeedsInline = true;

                                return (
                                    <li key={i} className="group truncate flex items-center justify-between">
                                        <span className="pr-2 flex items-center gap-2">
                                            {isOpen === true && <span title="open"><CheckCircle className="h-4 w-4 text-green-500" /></span>}
                                            {isOpen === false && <span title="closed"><XCircle className="h-4 w-4 text-red-500" /></span>}
                                            {isZombie && <span title="zombie"><AlertTriangle className="h-4 w-4 text-yellow-500" /></span>}
                                            <span title={name} className="truncate">{shortenPath(name, 65)}</span>
                                            <button
                                                onClick={() => copyToClipboard(name, i)}
                                                className="ml-1 p-1 rounded hover:bg-muted/30 opacity-0 group-hover:opacity-100 transition"
                                                title="Copy full path"
                                                aria-label="Copy full path"
                                            >
                                                {copiedIdx === i ? <CheckCircle className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                                            </button>
                                        </span>
                                        <span className="text-muted-foreground/80 flex items-center gap-2">
                                            <span>R {fileReadDisplay}</span>
                                            {showSpeedsInline && sp && <span className="text-[10px] text-muted-foreground/60">({formatSpeed(spReadBps)})</span>}
                                            <span>·</span>
                                            <span>W {fileWriteDisplay}</span>
                                            {showSpeedsInline && sp && <span className="text-[10px] text-muted-foreground/60">({formatSpeed(spWriteBps)})</span>}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <div className="text-[11px]">No per-file list available. Totals: R {formatBytes(fileTotalRead)} · W {formatBytes(fileTotalWritten)}</div>
                    )}
                </div>
            )}

            {/* Network popup */}
            {showNetPopup && (
                <div style={{ width: 'min(640px, 100%)' }} className="absolute left-1/2 top-28 z-40 max-h-56 overflow-auto p-2 bg-background border border-border/50 rounded shadow-lg text-[11px] text-muted-foreground transform -translate-x-1/2">
                    <div className="mb-1 flex items-center justify-between">
                        <div className="font-semibold">Network interfaces</div>
                        <button onClick={() => setShowNetPopup(false)} className="p-1 rounded hover:bg-muted/30"><X className="h-4 w-4" /></button>
                    </div>
                    {Array.isArray(net?.counters?.interfaces) && net.counters.interfaces.length > 0 ? (
                        <table className="w-full text-left text-[11px]"><thead><tr><th className="text-muted-foreground/80 pr-2">Iface</th><th className="text-muted-foreground/80 pr-2">Rx</th><th className="text-muted-foreground/80 pr-2">Tx</th><th className="text-muted-foreground/80 pr-2">Rx/s</th><th className="text-muted-foreground/80">Tx/s</th></tr></thead>
                        <tbody>
                            {net.counters.interfaces.map((it: any, idx: number) => {
                                const name = it.name ?? it.iface ?? `iface${idx}`;
                                const rx = it.rx ?? it.total_rx ?? 0;
                                const tx = it.tx ?? it.total_tx ?? 0;
                                // find speed entry
                                const speedArr = Array.isArray(net?.speed?.interfaces) ? net.speed.interfaces : [];
                                const sp = speedArr.find((s: any) => s.name === name) ?? {};
                                const rxBps = sp.rx_bps ?? sp.read_bps ?? 0;
                                const txBps = sp.tx_bps ?? sp.write_bps ?? 0;
                                const active = (rxBps ?? 0) > 0 || (txBps ?? 0) > 0;
                                return (
                                    <tr key={idx}>
                                        <td className="pr-2 flex items-center gap-2">
                                            {active ? <span title="active"><CheckCircle className="h-4 w-4 text-green-500" /></span> : <span title="inactive"><XCircle className="h-4 w-4 text-gray-400" /></span>}
                                            <span>{name}</span>
                                        </td>
                                        <td className="pr-2">{formatBytes(rx)}</td>
                                        <td className="pr-2">{formatBytes(tx)}</td>
                                        <td className="pr-2">{formatSpeed(rxBps)}</td>
                                        <td>{formatSpeed(txBps)}</td>
                                    </tr>
                                );
                            })}
                        </tbody></table>
                    ) : (
                        <div className="text-[11px]">No per-interface data available. Totals: Rx {formatBytes(netTotalRx)} · Tx {formatBytes(netTotalTx)}</div>
                    )}
                </div>
            )}

            
        </div>
    );
}
