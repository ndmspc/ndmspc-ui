import { ArrowDown, ArrowUp } from 'lucide-react';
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
    const [sampleDtMs, setSampleDtMs] = useState<number | null>(null);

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
            const numCpus = (typeof navigator !== 'undefined' && (navigator as any).hardwareConcurrency) ? (navigator as any).hardwareConcurrency : 1;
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
        <div className={`${className ?? ''} mb-3 p-3 rounded bg-muted/20 border border-border/30 text-[12px]`}>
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
                            <span className="ml-1 font-semibold text-foreground">{numCpus}</span>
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
                    <p className="text-muted-foreground uppercase text-[11px] font-bold mb-1">Files</p>
                    <div className="font-semibold text-foreground">Sum: R {formatBytes(fileTotalRead)} · W {formatBytes(fileTotalWritten)}</div>
                    <div className="text-[11px] text-muted-foreground">Speed: R {formatSpeed(fileSpeedRead)} · W {formatSpeed(fileSpeedWrite)}</div>
                </div>
                <div>
                    <p className="text-muted-foreground uppercase text-[11px] font-bold mb-1">Network</p>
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
        </div>
    );
}
