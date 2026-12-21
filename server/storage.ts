import { db } from "./db";
import { checklists, guides, products, cleaningInspections, cleaningReplies, checklistReplies, staffScoreNotifications, cleaningMonitoringFeedback, cleaningDrafts, cleaningItemGuides, branchAccessCodes, powerMeterReadings, type PowerMeterReading, type InsertPowerMeterReading, type Checklist, type InsertChecklist, type Guide, type InsertGuide, type Product, type InsertProduct, type CleaningInspection, type InsertCleaning, type CleaningReply, type InsertCleaningReply, type ChecklistReply, type InsertChecklistReply, type CleaningMonitoringFeedback, type InsertCleaningMonitoringFeedback, type CleaningDraft, type InsertCleaningDraft, type CleaningItemData, type CleaningItemGuide, type InsertCleaningItemGuide } from "../shared/schema";
import { desc, eq, asc, gte, lte, and, sql, isNotNull, getTableColumns, type SQL } from "drizzle-orm";

export type CleaningInspectionFilters = { branch?: string; date?: string; from?: Date; to?: Date; lite?: boolean };

function filterGuidesByDate(rows: Guide[], year?: number, month?: number): Guide[] {
  if (!year || !month) return rows;
  const reqVal = year * 12 + month;
  return rows.filter(g => {
    if (g.validFromYear == null) return true;
    const fromVal = g.validFromYear * 12 + (g.validFromMonth ?? 1);
    const toVal = g.validToYear != null ? g.validToYear * 12 + (g.validToMonth ?? 12) : Infinity;
    return reqVal >= fromVal && reqVal <= toVal;
  });
}

export type StaffNotification = {
  id: number;
  notifCategory: 'comment_reply' | 'score_change' | 'guide_update';
  type: 'vm_comment' | 'vm_reply' | 'cleaning_comment' | 'cleaning_reply' | 'vm_score' | 'cleaning_score' | 'guide';
  createdAt: Date;
  branch: string;
  content?: string | null;
  photoUrl?: string | null;
  checklistId?: number;
  product?: string;
  category?: string;
  cleaningId?: number;
  zone?: string;
  inspectionTime?: string;
  itemName?: string;
  oldStatus?: string;
  newStatus?: string;
};

export type AdminNotification = {
  id: number;
  notifType: 'new_inspection' | 'reply';
  type: 'vm' | 'cleaning';
  createdAt: Date;
  branch: string;
  // reply-only
  replyId?: number;
  content?: string | null;
  photoUrl?: string | null;
  // vm
  checklistId?: number;
  product?: string;
  category?: string;
  // cleaning
  cleaningId?: number;
  zone?: string;
  inspectionTime?: string;
};

export interface IStorage {
  getChecklists(filters?: { branch?: string; category?: string }): Promise<Checklist[]>;
  getChecklist(id: number): Promise<Checklist | undefined>;
  createChecklist(checklist: InsertChecklist): Promise<Checklist>;
  updateChecklist(id: number, data: Partial<InsertChecklist>): Promise<Checklist | undefined>;
  deleteChecklist(id: number): Promise<void>;
  getGuides(): Promise<Guide[]>;
  getGuide(id: number): Promise<Guide | undefined>;
  getGuideByProduct(product: string, storeType?: string | null): Promise<Guide | undefined>;
  getGuidesByProduct(product: string, year?: number, month?: number): Promise<Guide[]>;
  getAdGuidesByProduct(product: string, year?: number, month?: number): Promise<Guide[]>;
  getQualityGuidesByProduct(product: string, year?: number, month?: number): Promise<Guide[]>;
  getAllAdGuideProducts(): Promise<string[]>;
  getValidGuideProducts(year: number, month: number): Promise<{ product: string; category: string; guideType: string; hasDateRange: boolean }[]>;
  createGuide(guide: InsertGuide): Promise<Guide>;
  updateGuide(id: number, guide: Partial<InsertGuide>): Promise<Guide | undefined>;
  deleteGuide(id: number): Promise<void>;
  getProductsByCategory(category: string): Promise<Product[]>;
  getProductByName(category: string, groupName: string, productName: string | null): Promise<Product | null>;
  createProduct(product: InsertProduct): Promise<Product>;
  updateProductFiles(id: number, fileUrls: string[]): Promise<Product>;
  deleteProduct(id: number): Promise<void>;
  getCleaningInspections(filters?: CleaningInspectionFilters): Promise<CleaningInspection[]>;
  findCleaningPhotoHash(hash: string): Promise<{ branch: string; zone: string; item: string; slot: "before" | "after"; createdAt: Date } | null>;
  getCleaningMonitoringFeedback(filters?: { branch?: string; year?: number; month?: number }): Promise<CleaningMonitoringFeedback[]>;
  upsertCleaningMonitoringFeedback(data: InsertCleaningMonitoringFeedback): Promise<CleaningMonitoringFeedback>;
  addMonitoringAfterPhoto(id: number, itemIndex: number, afterPhotoUrl: string): Promise<CleaningMonitoringFeedback | undefined>;
  getCleaningDrafts(branch?: string): Promise<CleaningDraft[]>;
  upsertCleaningDraft(data: InsertCleaningDraft): Promise<CleaningDraft>;
  deleteCleaningDraft(branch: string, zone: string): Promise<void>;
  getCleaningItemGuides(): Promise<CleaningItemGuide[]>;
  upsertCleaningItemGuide(data: InsertCleaningItemGuide): Promise<CleaningItemGuide>;
  verifyBranchAccessCode(branch: string, code: string): Promise<boolean>;
  findBranchByAccessCode(code: string): Promise<string | null>;
  upsertCleaningInspection(data: InsertCleaning): Promise<{ record: CleaningInspection; created: boolean }>;
  updateCleaningInspection(id: number, data: Record<string, any>): Promise<CleaningInspection | undefined>;
  deleteCleaningInspection(id: number): Promise<void>;
  getCleaningReplies(cleaningId: number): Promise<CleaningReply[]>;
  addCleaningReply(data: InsertCleaningReply): Promise<CleaningReply>;
  updateCleaningItemStatus(id: number, itemName: string, newStatus: string): Promise<CleaningInspection | undefined>;
  updateChecklistItemStatus(id: number, itemName: string, newStatus: string): Promise<Checklist | undefined>;
  getChecklistReplies(checklistId: number): Promise<ChecklistReply[]>;
  addChecklistReply(data: InsertChecklistReply): Promise<ChecklistReply>;
  getAdminNotifications(): Promise<AdminNotification[]>;
  getStaffNotifications(branch: string): Promise<StaffNotification[]>;
  getPowerMeterReadings(filters: { branch?: string; from?: string; to?: string }): Promise<PowerMeterReading[]>;
  upsertPowerMeterReading(data: InsertPowerMeterReading): Promise<PowerMeterReading>;
  deletePowerMeterReading(id: number): Promise<boolean>;
}

export class DatabaseStorage implements IStorage {
  async getChecklists(filters?: { branch?: string; category?: string }): Promise<Checklist[]> {
    // Filter in the DB so only the requested branch/category rows leave it (DB transfer is billed).
    const conds: SQL[] = [];
    if (filters?.branch) conds.push(eq(checklists.branch, filters.branch));
    if (filters?.category) conds.push(eq(checklists.category, filters.category));
    const query = db.select().from(checklists).orderBy(desc(checklists.createdAt));
    return conds.length > 0 ? await query.where(and(...conds)) : await query;
  }

  async getChecklist(id: number): Promise<Checklist | undefined> {
    const [checklist] = await db.select().from(checklists).where(eq(checklists.id, id));
    return checklist;
  }

  async createChecklist(insertChecklist: InsertChecklist): Promise<Checklist> {
    const [checklist] = await db.insert(checklists).values(insertChecklist as typeof checklists.$inferInsert).returning();
    return checklist;
  }

  async updateChecklist(id: number, data: Partial<InsertChecklist>): Promise<Checklist | undefined> {
    const [checklist] = await db.update(checklists)
      .set(data as Partial<typeof checklists.$inferInsert>)
      .where(eq(checklists.id, id))
      .returning();
    return checklist;
  }

  async deleteChecklist(id: number): Promise<void> {
    await db.delete(checklists).where(eq(checklists.id, id));
  }

  async getGuides(): Promise<Guide[]> {
    return await db.select().from(guides).orderBy(desc(guides.updatedAt));
  }

  async getGuide(id: number): Promise<Guide | undefined> {
    const [guide] = await db.select().from(guides).where(eq(guides.id, id));
    return guide;
  }

  async getGuideByProduct(product: string, storeType?: string | null): Promise<Guide | undefined> {
    if (storeType) {
      const [guide] = await db.select().from(guides).where(
        and(eq(guides.product, product), eq(guides.storeType, storeType))
      );
      return guide;
    }
    const [guide] = await db.select().from(guides).where(eq(guides.product, product));
    return guide;
  }

  async getGuidesByProduct(product: string, year?: number, month?: number): Promise<Guide[]> {
    const rows = await db.select().from(guides).where(
      and(eq(guides.product, product), eq(guides.guideType, 'vm'))
    );
    return filterGuidesByDate(rows, year, month);
  }

  async getAdGuidesByProduct(product: string, year?: number, month?: number): Promise<Guide[]> {
    const rows = await db.select().from(guides).where(
      and(eq(guides.product, product), eq(guides.guideType, 'ad'))
    );
    return filterGuidesByDate(rows, year, month);
  }

  async getQualityGuidesByProduct(product: string, year?: number, month?: number): Promise<Guide[]> {
    const rows = await db.select().from(guides).where(
      and(eq(guides.product, product), eq(guides.guideType, 'quality'))
    );
    return filterGuidesByDate(rows, year, month);
  }

  async getAllAdGuideProducts(): Promise<string[]> {
    const rows = await db.selectDistinct({ product: guides.product }).from(guides).where(
      and(eq(guides.guideType, 'ad'), isNotNull(guides.product))
    );
    return rows.map(r => r.product as string).filter(Boolean);
  }

  async getValidGuideProducts(year: number, month: number): Promise<{ product: string; category: string; guideType: string; hasDateRange: boolean }[]> {
    const all = await db.select().from(guides);
    const filtered = filterGuidesByDate(all, year, month);
    const seen = new Set<string>();
    const result: { product: string; category: string; guideType: string; hasDateRange: boolean }[] = [];
    for (const g of filtered) {
      const key = `${g.product}:${g.guideType}`;
      if (!seen.has(key)) {
        seen.add(key);
        const hasDateRange = !!(g.validFromYear && g.validFromMonth);
        result.push({ product: g.product, category: g.category, guideType: g.guideType, hasDateRange });
      }
    }
    return result;
  }

  async createGuide(insertGuide: InsertGuide): Promise<Guide> {
    const [guide] = await db.insert(guides).values(insertGuide).returning();
    return guide;
  }

  async updateGuide(id: number, data: Partial<InsertGuide>): Promise<Guide | undefined> {
    const [guide] = await db.update(guides)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(guides.id, id))
      .returning();
    return guide;
  }

  async deleteGuide(id: number): Promise<void> {
    await db.delete(guides).where(eq(guides.id, id));
  }

  async getProductsByCategory(category: string): Promise<Product[]> {
    return await db.select().from(products)
      .where(eq(products.category, category))
      .orderBy(asc(products.groupName), asc(products.productName));
  }

  async getProductByName(category: string, groupName: string, productName: string | null): Promise<Product | null> {
    const conds = [eq(products.category, category), eq(products.groupName, groupName)];
    if (productName) {
      conds.push(eq(products.productName, productName));
    } else {
      conds.push(sql`product_name IS NULL`);
    }
    const rows = await db.select().from(products).where(and(...conds)).limit(1);
    return rows[0] ?? null;
  }

  async createProduct(insertProduct: InsertProduct): Promise<Product> {
    const [product] = await db.insert(products).values(insertProduct).returning();
    return product;
  }

  async updateProductFiles(id: number, fileUrls: string[]): Promise<Product> {
    const [product] = await db.update(products).set({ fileUrls }).where(eq(products.id, id)).returning();
    return product;
  }

  async deleteProduct(id: number): Promise<void> {
    await db.delete(products).where(eq(products.id, id));
  }

  async getCleaningInspections(filters?: CleaningInspectionFilters): Promise<CleaningInspection[]> {
    const conds: SQL[] = [];
    if (filters?.branch) {
      conds.push(eq(cleaningInspections.branch, filters.branch));
      if (filters.date) conds.push(gte(cleaningInspections.createdAt, new Date(filters.date)));
    }
    if (filters?.from) conds.push(gte(cleaningInspections.createdAt, filters.from));
    if (filters?.to) conds.push(lte(cleaningInspections.createdAt, filters.to));
    // lite: each item keeps only its status (no photos/memo) — enough for scores, counts and the
    // Excel export, at a fraction of the size. The stripping happens in the DB, so the photo data
    // never leaves it.
    const columns = filters?.lite
      ? {
          ...getTableColumns(cleaningInspections),
          items: sql<Record<string, CleaningItemData> | null>`(
            select jsonb_object_agg(e.key, jsonb_build_object('status', e.value->'status'))
            from jsonb_each(${cleaningInspections.items}) as e
          )`.as("items"),
        }
      : getTableColumns(cleaningInspections);
    const query = db.select(columns).from(cleaningInspections).orderBy(desc(cleaningInspections.createdAt));
    return (conds.length > 0 ? await query.where(and(...conds)) : await query) as CleaningInspection[];
  }

  async findCleaningPhotoHash(hash: string): Promise<{ branch: string; zone: string; item: string; slot: "before" | "after"; createdAt: Date } | null> {
    // Only rows whose items text contains the hash leave the DB (usually none), instead of every
    // record on every photo upload. The exact item/slot check below stays the same.
    if (!/^[0-9a-f]{16,128}$/i.test(hash)) return null;
    const rows = await db.select().from(cleaningInspections)
      .where(sql`${cleaningInspections.items}::text like ${"%" + hash + "%"}`);
    for (const row of rows) {
      const items = (row.items as Record<string, any>) || {};
      for (const [itemName, data] of Object.entries(items)) {
        // Current shape: arrays of photos (beforePhotos/afterPhotos). Legacy rows
        // (before multi-photo support) only have the singular beforePhotoHash/afterPhotoHash.
        if (data?.beforePhotos?.some((p: any) => p?.hash === hash)) {
          return { branch: row.branch, zone: row.zone, item: itemName, slot: "before", createdAt: row.createdAt };
        }
        if (data?.afterPhotos?.some((p: any) => p?.hash === hash)) {
          return { branch: row.branch, zone: row.zone, item: itemName, slot: "after", createdAt: row.createdAt };
        }
        if (data?.beforePhotoHash === hash) {
          return { branch: row.branch, zone: row.zone, item: itemName, slot: "before", createdAt: row.createdAt };
        }
        if (data?.afterPhotoHash === hash) {
          return { branch: row.branch, zone: row.zone, item: itemName, slot: "after", createdAt: row.createdAt };
        }
      }
    }
    return null;
  }

  async getCleaningMonitoringFeedback(filters?: { branch?: string; year?: number; month?: number }): Promise<CleaningMonitoringFeedback[]> {
    const conditions = [];
    if (filters?.branch) conditions.push(eq(cleaningMonitoringFeedback.branch, filters.branch));
    if (filters?.year) conditions.push(eq(cleaningMonitoringFeedback.year, filters.year));
    if (filters?.month) conditions.push(eq(cleaningMonitoringFeedback.month, filters.month));
    const query = db.select().from(cleaningMonitoringFeedback).orderBy(desc(cleaningMonitoringFeedback.createdAt));
    if (conditions.length > 0) {
      return await query.where(and(...conditions));
    }
    return await query;
  }

  async upsertCleaningMonitoringFeedback(data: InsertCleaningMonitoringFeedback): Promise<CleaningMonitoringFeedback> {
    const existing = await db.select().from(cleaningMonitoringFeedback)
      .where(and(
        eq(cleaningMonitoringFeedback.branch, data.branch),
        eq(cleaningMonitoringFeedback.year, data.year),
        eq(cleaningMonitoringFeedback.month, data.month),
      ))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db.update(cleaningMonitoringFeedback)
        .set({ items: data.items as typeof cleaningMonitoringFeedback.$inferInsert["items"] })
        .where(eq(cleaningMonitoringFeedback.id, existing[0].id))
        .returning();
      return updated;
    }

    const [row] = await db.insert(cleaningMonitoringFeedback).values(data as typeof cleaningMonitoringFeedback.$inferInsert).returning();
    return row;
  }

  async addMonitoringAfterPhoto(id: number, itemIndex: number, afterPhotoUrl: string): Promise<CleaningMonitoringFeedback | undefined> {
    const [existing] = await db.select().from(cleaningMonitoringFeedback).where(eq(cleaningMonitoringFeedback.id, id));
    if (!existing) return undefined;
    const items = ((existing.items as any[]) || []).slice();
    if (!items[itemIndex]) return existing;
    items[itemIndex] = { ...items[itemIndex], afterPhotoUrl };
    const [updated] = await db.update(cleaningMonitoringFeedback)
      .set({ items })
      .where(eq(cleaningMonitoringFeedback.id, id))
      .returning();
    return updated;
  }

  async getCleaningDrafts(branch?: string): Promise<CleaningDraft[]> {
    const query = db.select().from(cleaningDrafts).orderBy(desc(cleaningDrafts.updatedAt));
    if (branch) {
      return await query.where(eq(cleaningDrafts.branch, branch));
    }
    return await query;
  }

  async upsertCleaningDraft(data: InsertCleaningDraft): Promise<CleaningDraft> {
    const existing = await db.select().from(cleaningDrafts)
      .where(and(eq(cleaningDrafts.branch, data.branch), eq(cleaningDrafts.zone, data.zone)))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db.update(cleaningDrafts)
        .set({ items: data.items as typeof cleaningDrafts.$inferInsert["items"], inspectionTime: data.inspectionTime, updatedAt: new Date() })
        .where(eq(cleaningDrafts.id, existing[0].id))
        .returning();
      return updated;
    }

    const [row] = await db.insert(cleaningDrafts).values(data as typeof cleaningDrafts.$inferInsert).returning();
    return row;
  }

  async deleteCleaningDraft(branch: string, zone: string): Promise<void> {
    await db.delete(cleaningDrafts).where(and(eq(cleaningDrafts.branch, branch), eq(cleaningDrafts.zone, zone)));
  }

  async getCleaningItemGuides(): Promise<CleaningItemGuide[]> {
    return await db.select().from(cleaningItemGuides);
  }

  async upsertCleaningItemGuide(data: InsertCleaningItemGuide): Promise<CleaningItemGuide> {
    const existing = await db.select().from(cleaningItemGuides)
      .where(and(eq(cleaningItemGuides.zone, data.zone), eq(cleaningItemGuides.item, data.item)))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db.update(cleaningItemGuides)
        .set({ bestPhotos: data.bestPhotos, worstPhotos: data.worstPhotos, bestNote: data.bestNote, worstNote: data.worstNote, updatedAt: new Date() })
        .where(eq(cleaningItemGuides.id, existing[0].id))
        .returning();
      return updated;
    }

    const [row] = await db.insert(cleaningItemGuides).values(data).returning();
    return row;
  }

  async verifyBranchAccessCode(branch: string, code: string): Promise<boolean> {
    const [row] = await db.select().from(branchAccessCodes).where(eq(branchAccessCodes.branch, branch));
    return !!row && row.code === code;
  }

  async findBranchByAccessCode(code: string): Promise<string | null> {
    const [row] = await db.select().from(branchAccessCodes).where(eq(branchAccessCodes.code, code));
    return row?.branch ?? null;
  }

  async upsertCleaningInspection(data: InsertCleaning): Promise<{ record: CleaningInspection; created: boolean }> {
    // Find existing record for same branch + zone + inspectionTime on same calendar day
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const existing = await db.select().from(cleaningInspections)
      .where(
        and(
          eq(cleaningInspections.branch, data.branch),
          eq(cleaningInspections.zone, data.zone),
          eq(cleaningInspections.inspectionTime, data.inspectionTime),
          gte(cleaningInspections.createdAt, todayStart)
        )
      )
      .orderBy(desc(cleaningInspections.createdAt))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db.update(cleaningInspections)
        .set({ items: data.items as typeof cleaningInspections.$inferInsert["items"], overallStatus: data.overallStatus })
        .where(eq(cleaningInspections.id, existing[0].id))
        .returning();
      return { record: updated, created: false };
    }

    const [row] = await db.insert(cleaningInspections).values(data as typeof cleaningInspections.$inferInsert).returning();
    return { record: row, created: true };
  }

  async updateCleaningInspection(id: number, data: Record<string, any>): Promise<CleaningInspection | undefined> {
    const [row] = await db.update(cleaningInspections).set(data as any).where(eq(cleaningInspections.id, id)).returning();
    return row;
  }

  async deleteCleaningInspection(id: number): Promise<void> {
    await db.delete(cleaningInspections).where(eq(cleaningInspections.id, id));
  }

  async getCleaningReplies(cleaningId: number): Promise<CleaningReply[]> {
    return await db.select().from(cleaningReplies)
      .where(eq(cleaningReplies.cleaningId, cleaningId))
      .orderBy(asc(cleaningReplies.createdAt));
  }

  async addCleaningReply(data: InsertCleaningReply): Promise<CleaningReply> {
    const [row] = await db.insert(cleaningReplies).values(data).returning();
    return row;
  }

  async getChecklistReplies(checklistId: number): Promise<ChecklistReply[]> {
    return await db.select().from(checklistReplies)
      .where(eq(checklistReplies.checklistId, checklistId))
      .orderBy(asc(checklistReplies.createdAt));
  }

  async addChecklistReply(data: InsertChecklistReply): Promise<ChecklistReply> {
    const [row] = await db.insert(checklistReplies).values(data).returning();
    return row;
  }

  async updateCleaningItemStatus(id: number, itemName: string, newStatus: string): Promise<CleaningInspection | undefined> {
    const [existing] = await db.select().from(cleaningInspections).where(eq(cleaningInspections.id, id));
    if (!existing) return undefined;
    const items = (existing.items as Record<string, any>) || {};
    if (!items[itemName]) return existing;
    const oldStatus = items[itemName].status;
    items[itemName] = { ...items[itemName], status: newStatus };
    const hasIssue = Object.values(items).some((v: any) => v.status === 'issue');
    const [updated] = await db.update(cleaningInspections)
      .set({ items, overallStatus: hasIssue ? 'issue' : 'ok' })
      .where(eq(cleaningInspections.id, id))
      .returning();
    return updated;
  }

  async getAdminNotifications(): Promise<AdminNotification[]> {
    // Staff replies — VM
    const vmReplies = await db
      .select({
        replyId: checklistReplies.id,
        checklistId: checklistReplies.checklistId,
        content: checklistReplies.content,
        photoUrl: checklistReplies.photoUrl,
        createdAt: checklistReplies.createdAt,
        branch: checklists.branch,
        product: checklists.product,
        category: checklists.category,
      })
      .from(checklistReplies)
      .innerJoin(checklists, eq(checklistReplies.checklistId, checklists.id))
      .where(eq(checklistReplies.authorType, 'staff'))
      .orderBy(desc(checklistReplies.createdAt))
      .limit(100);

    // Staff replies — cleaning
    const cleanReplies = await db
      .select({
        replyId: cleaningReplies.id,
        cleaningId: cleaningReplies.cleaningId,
        content: cleaningReplies.content,
        photoUrl: cleaningReplies.photoUrl,
        createdAt: cleaningReplies.createdAt,
        branch: cleaningInspections.branch,
        zone: cleaningInspections.zone,
        inspectionTime: cleaningInspections.inspectionTime,
      })
      .from(cleaningReplies)
      .innerJoin(cleaningInspections, eq(cleaningReplies.cleaningId, cleaningInspections.id))
      .where(eq(cleaningReplies.authorType, 'staff'))
      .orderBy(desc(cleaningReplies.createdAt))
      .limit(100);

    // New VM inspections
    const newVM = await db
      .select({
        id: checklists.id,
        branch: checklists.branch,
        product: checklists.product,
        category: checklists.category,
        createdAt: checklists.createdAt,
      })
      .from(checklists)
      .orderBy(desc(checklists.createdAt))
      .limit(60);

    // New cleaning inspections — only zones with issues
    const newCleaning = await db
      .select({
        id: cleaningInspections.id,
        branch: cleaningInspections.branch,
        zone: cleaningInspections.zone,
        inspectionTime: cleaningInspections.inspectionTime,
        createdAt: cleaningInspections.createdAt,
      })
      .from(cleaningInspections)
      .where(eq(cleaningInspections.overallStatus, 'issue'))
      .orderBy(desc(cleaningInspections.createdAt))
      .limit(60);

    const all: AdminNotification[] = [
      ...vmReplies.map((r, i) => ({
        id: i, replyId: r.replyId, notifType: 'reply' as const, type: 'vm' as const,
        content: r.content, photoUrl: r.photoUrl, createdAt: r.createdAt,
        branch: r.branch, checklistId: r.checklistId, product: r.product ?? undefined, category: r.category ?? undefined,
      })),
      ...cleanReplies.map((r, i) => ({
        id: vmReplies.length + i, replyId: r.replyId, notifType: 'reply' as const, type: 'cleaning' as const,
        content: r.content, photoUrl: r.photoUrl, createdAt: r.createdAt,
        branch: r.branch, cleaningId: r.cleaningId, zone: r.zone ?? undefined, inspectionTime: r.inspectionTime ?? undefined,
      })),
      ...newVM.map((r, i) => ({
        id: vmReplies.length + cleanReplies.length + i,
        notifType: 'new_inspection' as const, type: 'vm' as const,
        createdAt: r.createdAt, branch: r.branch, checklistId: r.id,
        product: r.product ?? undefined, category: r.category ?? undefined,
      })),
      ...newCleaning.map((r, i) => ({
        id: vmReplies.length + cleanReplies.length + newVM.length + i,
        notifType: 'new_inspection' as const, type: 'cleaning' as const,
        createdAt: r.createdAt, branch: r.branch, cleaningId: r.id,
        zone: r.zone ?? undefined, inspectionTime: r.inspectionTime ?? undefined,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
     .slice(0, 120);

    return all;
  }

  async getStaffNotifications(branch: string): Promise<StaffNotification[]> {
    // Admin comments on VM checklists
    const vmWithComment = await db
      .select({
        id: checklists.id,
        branch: checklists.branch,
        product: checklists.product,
        category: checklists.category,
        adminComment: checklists.adminComment,
        createdAt: checklists.createdAt,
      })
      .from(checklists)
      .where(and(eq(checklists.branch, branch), sql`${checklists.adminComment} IS NOT NULL`))
      .orderBy(desc(checklists.createdAt));

    // Admin replies in VM checklist threads
    const vmAdminReplies = await db
      .select({
        replyId: checklistReplies.id,
        checklistId: checklistReplies.checklistId,
        content: checklistReplies.content,
        photoUrl: checklistReplies.photoUrl,
        createdAt: checklistReplies.createdAt,
        product: checklists.product,
        category: checklists.category,
        branch: checklists.branch,
      })
      .from(checklistReplies)
      .innerJoin(checklists, eq(checklistReplies.checklistId, checklists.id))
      .where(and(eq(checklists.branch, branch), eq(checklistReplies.authorType, 'admin')))
      .orderBy(desc(checklistReplies.createdAt));

    // Admin comments on cleaning inspections
    const cleaningWithComment = await db
      .select({
        id: cleaningInspections.id,
        branch: cleaningInspections.branch,
        zone: cleaningInspections.zone,
        inspectionTime: cleaningInspections.inspectionTime,
        adminComment: cleaningInspections.adminComment,
        createdAt: cleaningInspections.createdAt,
      })
      .from(cleaningInspections)
      .where(and(eq(cleaningInspections.branch, branch), sql`${cleaningInspections.adminComment} IS NOT NULL`))
      .orderBy(desc(cleaningInspections.createdAt));

    // Admin replies in cleaning threads
    const cleaningAdminReplies = await db
      .select({
        replyId: cleaningReplies.id,
        cleaningId: cleaningReplies.cleaningId,
        content: cleaningReplies.content,
        photoUrl: cleaningReplies.photoUrl,
        createdAt: cleaningReplies.createdAt,
        zone: cleaningInspections.zone,
        inspectionTime: cleaningInspections.inspectionTime,
        branch: cleaningInspections.branch,
      })
      .from(cleaningReplies)
      .innerJoin(cleaningInspections, eq(cleaningReplies.cleaningId, cleaningInspections.id))
      .where(and(eq(cleaningInspections.branch, branch), eq(cleaningReplies.authorType, 'admin')))
      .orderBy(desc(cleaningReplies.createdAt));

    // Score change notifications (admin item status overrides)
    const scoreChanges = await db
      .select()
      .from(staffScoreNotifications)
      .where(eq(staffScoreNotifications.branch, branch))
      .orderBy(desc(staffScoreNotifications.createdAt))
      .limit(80);

    const commentReplies: StaffNotification[] = [
      ...vmWithComment.map((r) => ({
        id: r.id,
        notifCategory: 'comment_reply' as const,
        type: 'vm_comment' as const,
        createdAt: r.createdAt,
        branch: r.branch,
        content: r.adminComment,
        checklistId: r.id,
        product: r.product ?? undefined,
        category: r.category ?? undefined,
      })),
      ...vmAdminReplies.map((r) => ({
        id: r.replyId,
        notifCategory: 'comment_reply' as const,
        type: 'vm_reply' as const,
        createdAt: r.createdAt,
        branch: r.branch,
        content: r.content,
        photoUrl: r.photoUrl,
        checklistId: r.checklistId,
        product: r.product ?? undefined,
        category: r.category ?? undefined,
      })),
      ...cleaningWithComment.map((r) => ({
        id: r.id,
        notifCategory: 'comment_reply' as const,
        type: 'cleaning_comment' as const,
        createdAt: r.createdAt,
        branch: r.branch,
        content: r.adminComment,
        cleaningId: r.id,
        zone: r.zone ?? undefined,
        inspectionTime: r.inspectionTime ?? undefined,
      })),
      ...cleaningAdminReplies.map((r) => ({
        id: r.replyId,
        notifCategory: 'comment_reply' as const,
        type: 'cleaning_reply' as const,
        createdAt: r.createdAt,
        branch: r.branch,
        content: r.content,
        photoUrl: r.photoUrl,
        cleaningId: r.cleaningId,
        zone: r.zone ?? undefined,
        inspectionTime: r.inspectionTime ?? undefined,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
     .slice(0, 60);

    const scoreNotifs: StaffNotification[] = scoreChanges.map(r => ({
      id: r.id,
      notifCategory: 'score_change' as const,
      type: (r.targetType === 'vm' ? 'vm_score' : 'cleaning_score') as 'vm_score' | 'cleaning_score',
      createdAt: r.createdAt,
      branch: r.branch,
      checklistId: r.checklistId ?? undefined,
      cleaningId: r.cleaningId ?? undefined,
      itemName: r.itemName,
      oldStatus: r.oldStatus ?? undefined,
      newStatus: r.newStatus,
      product: r.product ?? undefined,
      category: r.category ?? undefined,
      zone: r.zone ?? undefined,
      inspectionTime: r.inspectionTime ?? undefined,
    }));

    // Guide update notifications (global, 7-day TTL)
    const guideNotifRows = await db
      .select()
      .from(staffScoreNotifications)
      .where(and(
        eq(staffScoreNotifications.branch, 'all'),
        eq(staffScoreNotifications.targetType, 'guide'),
        sql`${staffScoreNotifications.createdAt} > NOW() - INTERVAL '7 days'`
      ))
      .orderBy(desc(staffScoreNotifications.createdAt))
      .limit(30);

    const guideNotifs: StaffNotification[] = guideNotifRows.map(r => ({
      id: r.id,
      notifCategory: 'guide_update' as const,
      type: 'guide' as const,
      createdAt: r.createdAt,
      branch: r.branch,
      itemName: r.itemName,
      newStatus: r.newStatus,
      product: r.product ?? undefined,
      category: r.category ?? undefined,
    }));

    return [...commentReplies, ...scoreNotifs, ...guideNotifs]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 120);
  }

  async updateChecklistItemStatus(id: number, itemName: string, newStatus: string): Promise<Checklist | undefined> {
    const [existing] = await db.select().from(checklists).where(eq(checklists.id, id));
    if (!existing) return undefined;
    const items = (existing.items as Record<string, string>) || {};
    if (!(itemName in items)) return existing;
    const oldStatus = items[itemName];
    const updatedItems = { ...items, [itemName]: newStatus };
    // Recalculate overall status
    const vals = Object.values(updatedItems);
    const overallStatus = vals.every(v => v === 'excellent') ? 'excellent'
      : vals.some(v => v === 'poor') ? 'poor' : 'average';
    const [updated] = await db.update(checklists)
      .set({ items: updatedItems, status: overallStatus })
      .where(eq(checklists.id, id))
      .returning();
    return updated;
  }

  // 전력량: dates are 'YYYY-MM-DD' text, so string comparison orders them correctly.
  async getPowerMeterReadings(filters: { branch?: string; from?: string; to?: string }): Promise<PowerMeterReading[]> {
    const conds: SQL[] = [];
    if (filters.branch) conds.push(eq(powerMeterReadings.branch, filters.branch));
    if (filters.from) conds.push(gte(powerMeterReadings.readingDate, filters.from));
    if (filters.to) conds.push(lte(powerMeterReadings.readingDate, filters.to));
    return await db.select().from(powerMeterReadings)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(asc(powerMeterReadings.branch), asc(powerMeterReadings.readingDate));
  }

  async upsertPowerMeterReading(data: InsertPowerMeterReading): Promise<PowerMeterReading> {
    const [row] = await db.insert(powerMeterReadings)
      .values({ branch: data.branch, readingDate: data.readingDate, meters: data.meters, staffName: data.staffName ?? null })
      .onConflictDoUpdate({
        target: [powerMeterReadings.branch, powerMeterReadings.readingDate],
        set: { meters: data.meters, staffName: data.staffName ?? null, updatedAt: new Date() },
      })
      .returning();
    return row;
  }

  async deletePowerMeterReading(id: number): Promise<boolean> {
    const rows = await db.delete(powerMeterReadings).where(eq(powerMeterReadings.id, id)).returning({ id: powerMeterReadings.id });
    return rows.length > 0;
  }
}

export const storage = new DatabaseStorage();
