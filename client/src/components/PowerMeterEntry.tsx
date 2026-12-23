import { useEffect, useMemo, useState } from "react";
import { Zap, Plus, X, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  usePowerMeterReadings, useSavePowerMeterReading, toDateKey, parseMeterInput, formatMeter, errorMessage, isBlank,
} from "@/hooks/use-power-meter";
import { POWER_METER_NAMES, meterMultiplier, meterName } from "@shared/power-meter";

const FONT = { fontFamily: "'Pretendard', sans-serif" };

// 새 점검 등록 → ⚡전력량 tab: today's reading of each meter for one store.
// Stores with fixed meter names (POWER_METER_NAMES) always get exactly those meters; others start
// from their last reading's meter count and press + when a meter is added.
export function PowerMeterEntry({ branch }: { branch: string }) {
  const { toast } = useToast();
  const today = toDateKey(new Date());
  const from = toDateKey(new Date(Date.now() - 60 * 24 * 60 * 60 * 1000));
  const { data: readings = [], isLoading } = usePowerMeterReadings({ branch, from, to: today });
  const save = useSavePowerMeterReading();

  const todayReading = readings.find(r => r.readingDate === today);
  const previous = useMemo(
    () => [...readings].filter(r => r.readingDate < today).sort((a, b) => b.readingDate.localeCompare(a.readingDate))[0],
    [readings, today],
  );

  const fixedNames = POWER_METER_NAMES[branch];
  const [values, setValues] = useState<string[] | null>(null);
  // Fill the form once the readings arrive: today's saved numbers, else empty boxes for each known meter.
  useEffect(() => {
    if (isLoading || values !== null) return;
    const count = fixedNames?.length ?? Math.max(1, todayReading?.meters.length ?? previous?.meters.length ?? 1);
    setValues(Array.from({ length: count }, (_, i) => (todayReading?.meters[i] != null ? String(todayReading.meters[i]) : "")));
  }, [isLoading, todayReading, previous, values, fixedNames]);

  if (isLoading || values === null) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>;
  }

  const parsed = values.map(parseMeterInput);
  const lower = parsed.map((n, i) => n != null && previous?.meters[i] != null && n < previous.meters[i]);

  const setValue = (i: number, v: string) => setValues(vs => vs!.map((x, j) => (j === i ? v : x)));
  const addMeter = () => setValues(vs => [...vs!, ""]);
  const removeMeter = (i: number) => setValues(vs => vs!.filter((_, j) => j !== i));

  const onSave = () => {
    // Blank boxes are fine (saved as "not read yet"); only text that isn't a number is an error.
    const bad = values.findIndex((v, i) => !isBlank(v) && parsed[i] == null);
    if (bad >= 0) {
      toast({ title: `${meterName(branch, bad)} 숫자를 확인해주세요`, description: "숫자만 입력할 수 있어요.", variant: "destructive" });
      return;
    }
    const filled = parsed.filter(n => n != null).length;
    if (filled === 0) {
      toast({ title: "계량기 숫자를 1개 이상 입력해주세요", variant: "destructive" });
      return;
    }
    let staffName: string | null = null;
    try { staffName = sessionStorage.getItem(`registrantName_${branch}`); } catch {}
    save.mutate(
      { branch, readingDate: today, meters: parsed, staffName },
      {
        onSuccess: () => toast({
          title: "전력량을 저장했어요",
          description: filled < values.length
            ? `${filled}/${values.length}개 저장 · 나머지는 나중에 입력하고 다시 저장하세요`
            : `${branch}점 · ${today}`,
        }),
        onError: err => toast({ title: "저장하지 못했어요", description: errorMessage(err), variant: "destructive" }),
      },
    );
  };

  return (
    <div className="px-4 md:px-[50px] py-6 max-w-xl mx-auto space-y-5" style={FONT}>
      <div className="text-center space-y-1.5">
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">
          <Zap className="w-3.5 h-3.5" /> {today.replace(/^(\d+)-(\d+)-(\d+)$/, (_, y, m, d) => `${+m}월 ${+d}일`)} 전력량
        </span>
        <p className="font-black text-2xl text-secondary">{branch}점</p>
        <p className="text-muted-foreground text-sm">매장 전체 계량기 숫자를 입력해주세요</p>
        {todayReading && (
          <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" /> 오늘 기록이 저장돼 있어요. 고치면 다시 저장하세요.
          </p>
        )}
      </div>

      <div className="space-y-3">
        {values.map((v, i) => (
          <div key={i} className="rounded-2xl border border-border p-4 space-y-2" data-testid={`power-meter-row-${i + 1}`}>
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">
                {fixedNames && <span className="mr-1.5 text-muted-foreground">{i + 1}.</span>}
                {meterName(branch, i)}
                {meterMultiplier(branch, i) !== 1 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold whitespace-nowrap">{meterMultiplier(branch, i)}배율</span>
                )}
              </span>
              {!fixedNames && values.length > 1 && (
                <button
                  onClick={() => removeMeter(i)}
                  className="p-1 rounded-full text-muted-foreground hover:bg-muted active:scale-95"
                  aria-label={`${meterName(branch, i)} 삭제`}
                  data-testid={`btn-remove-meter-${i + 1}`}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                value={v}
                onChange={e => setValue(i, e.target.value)}
                placeholder="계량기 숫자"
                className="w-full h-12 rounded-xl border border-border pl-4 pr-14 text-lg font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#006341]"
                data-testid={`input-meter-${i + 1}`}
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground pointer-events-none">kWh</span>
            </div>
            {previous?.meters[i] != null && (
              <p className="text-xs text-muted-foreground">
                지난 기록 ({previous.readingDate.slice(5).replace("-", "/")}): {formatMeter(previous.meters[i])} kWh
              </p>
            )}
            {lower[i] && (
              <p className="flex items-center gap-1 text-xs font-semibold text-red-600">
                <AlertTriangle className="w-3.5 h-3.5" /> 지난 기록보다 작아요. 숫자를 다시 확인해주세요.
              </p>
            )}
          </div>
        ))}
      </div>

      {!fixedNames && (
        <button
          onClick={addMeter}
          className="w-full py-3 rounded-2xl border-2 border-dashed border-border text-muted-foreground font-bold flex items-center justify-center gap-1.5 active:scale-[0.98]"
          data-testid="btn-add-meter"
        >
          <Plus className="w-4 h-4" /> 계량기 추가
        </button>
      )}

      <button
        onClick={onSave}
        disabled={save.isPending}
        className="w-full py-4 rounded-2xl text-white font-black text-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
        style={{ background: "#006341" }}
        data-testid="btn-save-power-meter"
      >
        {save.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Zap className="w-5 h-5" />} 저장
      </button>
    </div>
  );
}
