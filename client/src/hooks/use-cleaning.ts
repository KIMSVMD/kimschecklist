import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest, getAuthHeaders } from "@/lib/queryClient";
import type { CleaningInspection, InsertCleaning, CleaningReply } from "@shared/schema";

// Ask only for the period a screen shows (from/to) and, when photos aren't needed, lite: true
// (items keep just their status). Loading every record with photos costs DB transfer each time.
export function useCleaningInspections(
  filters?: { branch?: string; date?: string; from?: Date; to?: Date; lite?: boolean },
  options?: { enabled?: boolean },
) {
  const params = new URLSearchParams();
  if (filters?.branch) params.set("branch", filters.branch);
  if (filters?.date) params.set("date", filters.date);
  if (filters?.from) params.set("from", filters.from.toISOString());
  if (filters?.to) params.set("to", filters.to.toISOString());
  if (filters?.lite) params.set("lite", "1");
  const qs = params.toString();
  return useQuery<CleaningInspection[]>({
    queryKey: ["/api/cleaning", filters?.branch, filters?.date, filters?.from?.toISOString(), filters?.to?.toISOString(), !!filters?.lite],
    queryFn: async () => {
      const res = await fetch(`/api/cleaning${qs ? `?${qs}` : ""}`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: options?.enabled ?? true,
  });
}

export async function checkCleaningPhotoHash(hash: string): Promise<{ duplicate: boolean; match: { branch: string; zone: string; item: string; slot: "before" | "after"; createdAt: string } | null }> {
  const res = await fetch("/api/cleaning/check-photo-hash", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeaders() },
    body: JSON.stringify({ hash }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export function useCreateCleaning() {
  return useMutation({
    mutationFn: (data: InsertCleaning) =>
      apiRequest("POST", "/api/cleaning", data).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning"] });
    },
  });
}

export function useDeleteCleaning() {
  return useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/cleaning/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning"] });
    },
  });
}

export function useSaveCleaningComment() {
  return useMutation({
    mutationFn: async ({ id, adminComment }: { id: number; adminComment: string }) => {
      const res = await fetch(`/api/cleaning/${id}/comment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ adminComment }),
      });
      if (!res.ok) throw new Error('코멘트 저장 실패');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning"] });
    },
  });
}

export function useConfirmCleaningComment() {
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/cleaning/${id}/confirm`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('확인 처리 실패');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning"] });
    },
  });
}

export function useCleaningReplies(cleaningId: number | null) {
  return useQuery<CleaningReply[]>({
    queryKey: ["/api/cleaning", cleaningId, "replies"],
    queryFn: async () => {
      const res = await fetch(`/api/cleaning/${cleaningId}/replies`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: cleaningId != null,
  });
}

export function useAddCleaningReply() {
  return useMutation({
    mutationFn: async ({ id, content, authorType, photoUrl, photoUrls }: { id: number; content: string; authorType: 'admin' | 'staff'; photoUrl?: string | null; photoUrls?: string[] | null }) => {
      const res = await fetch(`/api/cleaning/${id}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ content, authorType, photoUrl: photoUrl ?? null, photoUrls: photoUrls ?? null }),
      });
      if (!res.ok) throw new Error('답글 저장 실패');
      return res.json();
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning", variables.id, "replies"] });
    },
  });
}

export function useUpdateCleaningItemStatus() {
  return useMutation({
    mutationFn: async ({ id, itemName, newStatus }: { id: number; itemName: string; newStatus: 'ok' | 'issue' }) => {
      const res = await fetch(`/api/cleaning/${id}/item-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ itemName, newStatus }),
      });
      if (!res.ok) throw new Error('항목 상태 변경 실패');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning"] });
    },
  });
}
