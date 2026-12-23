import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Pencil, Trash2, Check, X, Zap } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { POWER_METER_BRANCHES, POWER_METER_MULTIPLIERS, POWER_METER_NAMES, POWER_PRICE_PER_KWH, meterMultiplier, meterName } from "@shared/power-meter";
import {
  usePowerMeterReadings, useSavePowerMeterReading, useDeletePowerMeterReading,
  toDateKey, parseMeterInput, formatMeter, errorMessage, isBlank,
} from "@/hooks/use-power-meter";

const BRANCHES = ['강남', '강서', '야탑', '불광', '송파', '부천', '평촌', '분당', '신구로', '구의', '유성', '일산', '수성', '광명', '쇼핑', '산본', '동수원', '해운대', '부산대', '괴정', '인천', '고잔', '중계', '청주', '김포'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 관리자 모드 → 전력량 관리: one store, one month of daily readings, with each day's usage
// (today's total minus the previous reading's total). Admins can correct or delete a day.
export function PowerMeterManager() {
  const { toast } = useToast();
  const now = new Date();
  const [branch, setBranch] = useState(POWER_METER_BRANCHES[0] ?? BRANCHES[0]);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const monthStart = toDateKey(new Date(year, month - 1, 1));
  const monthEnd = toDateKey(new Date(year, month, 0));
  // Read from 2 weeks before the month so the 1st's usage can use the last reading of the previous month.
  const from = toDateKey(new Date(year, month - 1, 1 - 14));
  const { data: readings = [], isLoading } = usePowerMeterReadings({ branch, from, to: monthEnd });
  const save = useSavePowerMeterReading();
  const remove = useDeletePowerMeterReading();

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValues, setEditValues] = useState<string[]>([]);

  const rows = useMemo(() => {
    const sorted = [...readings].sort((a, b) => a.readingDate.localeCompare(b.readingDate));
    // Usage per meter = this reading − that meter's latest earlier reading; the day's usage is the
    // sum over meters read on both. A meter left blank simply carries its last reading forward.
    const last: (number | null)[] = [];
    return sorted
      .map(r => {
        const total = r.meters.reduce<number>((a, m, i) => a + (m ?? 0) * meterMultiplier(branch, i), 0);
        let usage: number | null = null;
        r.meters.forEach((m, i) => {
          if (m != null && last[i] != null) usage = (usage ?? 0) + (m - (last[i] as number)) * meterMultiplier(branch, i);
        });
        r.meters.forEach((m, i) => { if (m != null) last[i] = m; });
        const filled = r.meters.filter(m => m != null).length;
        return { ...r, total, usage: usage as number | null, filled };
      })
      .filter(r => r.readingDate >= monthStart);
  }, [readings, monthStart, branch]);

  const meterCount = POWER_METER_NAMES[branch]?.length ?? Math.max(1, ...rows.map(r => r.meters.length));
  const monthUsage = rows.reduce((a, r) => a + (r.usage ?? 0), 0);
  // 이번 달 예상 금액 (estimate): average daily usage so far × days in the month × 단가.
  const usageDays = rows.filter(r => r.usage != null).length;
  const daysInMonth = new Date(year, month, 0).getDate();
  const dailyAvg = usageDays ? monthUsage / usageDays : 0;
  const estimatedCost = Math.round(dailyAvg * daysInMonth * POWER_PRICE_PER_KWH);

  const shiftMonth = (d: number) => {
    const m = new Date(year, month - 1 + d, 1);
    setYear(m.getFullYear());
    setMonth(m.getMonth() + 1);
    setEditingId(null);
  };

  const startEdit = (id: number, meters: (number | null)[]) => {
    setEditingId(id);
    // Show a box for every meter column, even if this day was saved with fewer meters.
    setEditValues(Array.from({ length: Math.max(meterCount, meters.length) }, (_, i) => (meters[i] != null ? String(meters[i]) : "")));
  };

  const saveEdit = (readingDate: string, staffName: string | null) => {
    const parsed = editValues.map(parseMeterInput);
    const bad = editValues.findIndex((v, i) => !isBlank(v) && parsed[i] == null);
    if (bad >= 0) {
      toast({ title: `${meterName(branch, bad)} 숫자를 확인해주세요`, variant: "destructive" });
      return;
    }
    save.mutate(
      { branch, readingDate, meters: parsed, staffName },
      {
        onSuccess: () => { setEditingId(null); toast({ title: "수정했어요" }); },
        onError: err => toast({ title: "수정하지 못했어요", description: errorMessage(err), variant: "destructive" }),
      },
    );
  };

  const onDelete = (id: number, readingDate: string) => {
    if (!window.confirm(`${branch}점 ${readingDate} 전력량 기록을 삭제할까요? 되돌릴 수 없어요.`)) return;
    remove.mutate(id, {
      onSuccess: () => toast({ title: "삭제했어요" }),
      onError: err => toast({ title: "삭제하지 못했어요", description: errorMessage(err), variant: "destructive" }),
    });
  };

  const dateLabel = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return `${m}/${d} (${WEEKDAYS[new Date(y, m - 1, d).getDay()]})`;
  };

  return (
    <div className="space-y-4" style={{ fontFamily: "'Pretendard', sans-serif" }}>
      <div className="rounded-xl bg-amber-50 text-amber-800 text-xs px-3 py-2">
        매장 화면의 ⚡전력량 탭은 지금 <b>{POWER_METER_BRANCHES.map(b => `${b}점`).join(', ')}</b>에만 보여요.
      </div>

      <div className="flex flex-col md:flex-row gap-2">
        <select
          value={branch}
          onChange={e => { setBranch(e.target.value); setEditingId(null); }}
          className="h-11 rounded-xl border border-border bg-white px-3 font-bold text-sm md:w-48"
          data-testid="select-power-branch"
        >
          {BRANCHES.map(b => (
            <option key={b} value={b}>{b}점{POWER_METER_BRANCHES.includes(b) ? ' ⚡' : ''}</option>
          ))}
        </select>
        <div className="flex items-center gap-3 bg-muted rounded-xl px-3 h-11 flex-1 justify-between">
          <button onClick={() => shiftMonth(-1)} className="active:scale-95" data-testid="btn-power-prev-month">
            <ChevronLeft className="w-4 h-4 text-muted-foreground" />
          </button>
          <span className="text-sm font-semibold">{year}년 {month}월</span>
          <button onClick={() => shiftMonth(1)} className="active:scale-95" data-testid="btn-power-next-month">
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-border p-3">
          <p className="text-xs text-muted-foreground">입력한 날</p>
          <p className="text-lg md:text-xl font-black">{rows.length}일</p>
        </div>
        <div className="rounded-xl border border-border p-3">
          <p className="text-xs text-muted-foreground">이번 달 사용량</p>
          <p className="text-[15px] md:text-xl font-black leading-tight break-all">{formatMeter(monthUsage)} <span className="text-xs md:text-sm font-bold text-muted-foreground">kWh</span></p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3" data-testid="card-power-estimate">
          <p className="text-xs text-muted-foreground">이번 달 예상 금액</p>
          <p className="text-[15px] md:text-xl font-black leading-tight break-all">{usageDays ? `${estimatedCost.toLocaleString('ko-KR')}원` : '-'}</p>
        </div>
      </div>
      <p className="text-xs text-muted-foreground -mt-2">
        ※ 예상 금액은 <b>추정치</b>예요. 하루 평균 사용량 {usageDays ? `${formatMeter(dailyAvg)} kWh` : '-'} × {month}월 {daysInMonth}일 × kWh당 {POWER_PRICE_PER_KWH.toLocaleString('ko-KR')}원으로 계산했어요. 실제 요금(기본요금·세금 등)과 다를 수 있어요.
      </p>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : rows.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Zap className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="font-medium">{branch}점 {month}월 전력량 기록이 없어요</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm tabular-nums" data-testid="table-power-meter">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left whitespace-nowrap">날짜</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">합계 (kWh)</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">전날 대비 사용량 (kWh)</th>
                {Array.from({ length: meterCount }, (_, i) => (
                  <th key={i} className="px-3 py-2 text-right whitespace-nowrap">
                    {meterName(branch, i)} (kWh)
                    {meterMultiplier(branch, i) !== 1 && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold whitespace-nowrap">{meterMultiplier(branch, i)}배율</span>
                    )}
                  </th>
                ))}
                <th className="px-3 py-2 text-left whitespace-nowrap">입력자</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const editing = editingId === r.id;
                return (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-2 whitespace-nowrap font-semibold">{dateLabel(r.readingDate)}</td>
                    <td className="px-3 py-2 text-right font-bold whitespace-nowrap">
                      {formatMeter(r.total)}
                      {r.filled < meterCount && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold" title="아직 입력하지 않은 계량기가 있어요">
                          {r.filled}/{meterCount} 입력
                        </span>
                      )}
                    </td>
                    <td className={`px-3 py-2 text-right whitespace-nowrap ${r.usage != null && r.usage < 0 ? 'text-red-600 font-bold' : ''}`}>
                      {r.usage == null ? '-' : formatMeter(r.usage)}
                      {r.usage != null && r.usage < 0 && <span className="ml-1 text-[10px]">확인 필요</span>}
                    </td>
                    {Array.from({ length: meterCount }, (_, i) => (
                      <td key={i} className="px-3 py-2 text-right whitespace-nowrap">
                        {editing && i < editValues.length ? (
                          <input
                            value={editValues[i]}
                            inputMode="decimal"
                            onChange={e => setEditValues(vs => vs.map((v, j) => (j === i ? e.target.value : v)))}
                            className="w-28 h-8 rounded-lg border border-border px-2 text-right"
                            data-testid={`input-edit-meter-${i + 1}`}
                          />
                        ) : (
                          formatMeter(r.meters[i])
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{r.staffName || '-'}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-right">
                      {editing ? (
                        <span className="inline-flex gap-1">
                          <button onClick={() => saveEdit(r.readingDate, r.staffName)} disabled={save.isPending}
                            className="p-1.5 rounded-lg bg-primary text-white" aria-label="저장" data-testid={`btn-save-edit-${r.id}`}>
                            <Check className="w-4 h-4" />
                          </button>
                          <button onClick={() => setEditingId(null)} className="p-1.5 rounded-lg bg-muted" aria-label="취소">
                            <X className="w-4 h-4" />
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex gap-1">
                          <button onClick={() => startEdit(r.id, r.meters)} className="p-1.5 rounded-lg hover:bg-muted" aria-label="수정" data-testid={`btn-edit-${r.id}`}>
                            <Pencil className="w-4 h-4 text-muted-foreground" />
                          </button>
                          <button onClick={() => onDelete(r.id, r.readingDate)} className="p-1.5 rounded-lg hover:bg-red-50" aria-label="삭제" data-testid={`btn-delete-${r.id}`}>
                            <Trash2 className="w-4 h-4 text-red-500" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        전날 대비 사용량 = 계량기마다 (그날 숫자 − 그 계량기의 바로 전 숫자)를 더한 값이에요. 비어 있는 계량기는 빼고 계산하고, 다음에 입력하면 그날까지 쓴 양이 한꺼번에 잡혀요.
        {POWER_METER_MULTIPLIERS[branch] && ' 배율 표시가 있는 계량기는 칸에는 계량기에 적힌 숫자를 그대로 보여주고, 합계·사용량·예상 금액에는 배율을 곱해서 계산해요.'}
      </p>
    </div>
  );
}
