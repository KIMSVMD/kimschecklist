import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, getAuthHeaders } from "@/lib/queryClient";
import type { PowerMeterReading, InsertPowerMeterReading } from "@shared/schema";

export type PowerMeterFilters = { branch?: string; from?: string; to?: string };

// 'YYYY-MM-DD' of a local calendar day (the browser runs in Korea time).
export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function usePowerMeterReadings(filters: PowerMeterFilters, options?: { enabled?: boolean }) {
  const params = new URLSearchParams();
  if (filters.branch) params.set("branch", filters.branch);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  const url = `/api/power-meter?${params.toString()}`;
  return useQuery<PowerMeterReading[]>({
    queryKey: ["/api/power-meter", filters.branch ?? "", filters.from ?? "", filters.to ?? ""],
    queryFn: async () => {
      const res = await fetch(url, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return res.json();
    },
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
  });
}

export function useSavePowerMeterReading() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertPowerMeterReading) => {
      const res = await apiRequest("PUT", "/api/power-meter", data);
      return (await res.json()) as PowerMeterReading;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/power-meter"] }),
  });
}

export function useDeletePowerMeterReading() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/power-meter/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/power-meter"] }),
  });
}

// "12,345.6" → 12345.6; empty or invalid → null.
export function parseMeterInput(v: string): number | null {
  const s = v.replace(/[,\s]/g, "");
  if (!s || !/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

export const isBlank = (v: string) => v.replace(/[,\s]/g, "") === "";

export function formatMeter(n: number | null | undefined): string {
  if (n == null) return "-";
  return n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
}

// Server error text is "403: {"message":"..."}" — pull the message out for a toast.
export function errorMessage(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const m = text.match(/"message"\s*:\s*"([^"]+)"/);
  return m ? m[1] : text;
}
