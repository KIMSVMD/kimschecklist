import { pgTable, text, serial, integer, timestamp, jsonb, boolean, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const checklists = pgTable("checklists", {
  id: serial("id").primaryKey(),
  branch: text("branch").notNull(),
  category: text("category").notNull(),
  product: text("product").notNull(),
  status: text("status").notNull(),
  photoUrl: text("photo_url"),
  photoUrls: text("photo_urls").array(),
  notes: text("notes"),
  items: jsonb("items").$type<Record<string, string>>(),
  adminComment: text("admin_comment"),
  commentConfirmed: boolean("comment_confirmed").default(false),
  staffReply: text("staff_reply"),
  year: integer("year"),
  month: integer("month"),
  adminScore: integer("admin_score"),
  adminItems: jsonb("admin_items").$type<Record<string, 'ok' | 'notok'>>(),
  adItems: jsonb("ad_items").$type<Record<string, string>>(),
  adPhotoUrls: text("ad_photo_urls").array(),
  adNotes: text("ad_notes"),
  adAdminScore: integer("ad_admin_score"),
  adAdminItems: jsonb("ad_admin_items").$type<Record<string, 'ok' | 'notok'>>(),
  qualityItems: jsonb("quality_items").$type<Record<string, any>>(),
  qualityPhotoUrls: text("quality_photo_urls").array(),
  qualityNotes: text("quality_notes"),
  qualityAdminScore: integer("quality_admin_score"),
  qualityAdminItems: jsonb("quality_admin_items").$type<Record<string, 'ok' | 'notok'>>(),
  qualityWeightedScore: text("quality_weighted_score"),
  checklistType: text("checklist_type").default('vm'),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at"),
});

export const insertChecklistSchema = createInsertSchema(checklists).omit({ 
  id: true, 
  createdAt: true,
  updatedAt: true,
});

export type InsertChecklist = z.infer<typeof insertChecklistSchema>;
export type Checklist = typeof checklists.$inferSelect;

export const guides = pgTable("guides", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  product: text("product").notNull(),
  storeType: text("store_type"),
  imageUrl: text("image_url"),
  imageUrls: text("image_urls").array(),
  videoUrl: text("video_url"),
  videoLinkUrl: text("video_link_url"),
  attachFileUrls: text("attach_file_urls").array(),
  points: text("points").array().notNull().default([]),
  items: text("items").array().notNull().default([]),
  guideType: text("guide_type").notNull().default('vm'),
  itemWeights: jsonb("item_weights").$type<Record<string, number>>(),
  validFromYear: integer("valid_from_year"),
  validFromMonth: integer("valid_from_month"),
  validToYear: integer("valid_to_year"),
  validToMonth: integer("valid_to_month"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertGuideSchema = createInsertSchema(guides).omit({
  id: true,
  updatedAt: true,
});

export type InsertGuide = z.infer<typeof insertGuideSchema>;
export type Guide = typeof guides.$inferSelect;

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  groupName: text("group_name").notNull(),
  productName: text("product_name"),
  brand: text("brand"),
  spec: text("spec"),
  displayZone: text("display_zone"),
  fileUrls: text("file_urls").array(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertProductSchema = createInsertSchema(products).omit({
  id: true,
  createdAt: true,
});

export type InsertProduct = z.infer<typeof insertProductSchema>;
export type Product = typeof products.$inferSelect;

// One uploaded photo attached to a cleaning item's before/after slot
export type CleaningPhotoEntry = { url: string; hash: string; at: string };

// A cleaning item's per-item record. beforePhotos/afterPhotos (arrays, current) let a
// slot hold more than one photo; the singular beforePhotoUrl/... fields are read-only
// legacy from before multi-photo support — old rows still have them, nothing writes
// them anymore.
export type CleaningItemData = {
  status: string;
  beforePhotos?: CleaningPhotoEntry[];
  afterPhotos?: CleaningPhotoEntry[];
  memo?: string | null;
  beforePhotoUrl?: string | null;
  beforePhotoHash?: string | null;
  beforePhotoAt?: string | null;
  afterPhotoUrl?: string | null;
  afterPhotoHash?: string | null;
  afterPhotoAt?: string | null;
};

// Cleaning inspection per zone per session
export const cleaningInspections = pgTable("cleaning_inspections", {
  id: serial("id").primaryKey(),
  branch: text("branch").notNull(),
  zone: text("zone").notNull(),
  inspectionTime: text("inspection_time").notNull(), // 오픈 / 마감
  items: jsonb("items").$type<Record<string, CleaningItemData>>(),
  overallStatus: text("overall_status").notNull(), // ok / issue
  staffName: text("staff_name"), // 등록자 이름, 새 점검 등록 코드 입력 시 받음 — 옛 기록엔 없을 수 있음
  adminComment: text("admin_comment"),
  commentConfirmed: boolean("comment_confirmed").default(false),
  staffReply: text("staff_reply"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCleaningSchema = createInsertSchema(cleaningInspections).omit({
  id: true,
  createdAt: true,
});

export type InsertCleaning = z.infer<typeof insertCleaningSchema>;
export type CleaningInspection = typeof cleaningInspections.$inferSelect;

// Thread replies for cleaning inspections (multiple per record, admin & staff both)
export const checklistReplies = pgTable("checklist_replies", {
  id: serial("id").primaryKey(),
  checklistId: integer("checklist_id").notNull().references(() => checklists.id, { onDelete: "cascade" }),
  authorType: text("author_type").notNull(), // 'admin' | 'staff'
  content: text("content").notNull(),
  photoUrl: text("photo_url"),
  photoUrls: text("photo_urls").array(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertChecklistReplySchema = createInsertSchema(checklistReplies).omit({ id: true, createdAt: true });
export type InsertChecklistReply = z.infer<typeof insertChecklistReplySchema>;
export type ChecklistReply = typeof checklistReplies.$inferSelect;

export const cleaningReplies = pgTable("cleaning_replies", {
  id: serial("id").primaryKey(),
  cleaningId: integer("cleaning_id").notNull().references(() => cleaningInspections.id, { onDelete: "cascade" }),
  authorType: text("author_type").notNull(), // 'admin' | 'staff'
  content: text("content").notNull(),
  photoUrl: text("photo_url"),
  photoUrls: text("photo_urls").array(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCleaningReplySchema = createInsertSchema(cleaningReplies).omit({
  id: true,
  createdAt: true,
});

export type InsertCleaningReply = z.infer<typeof insertCleaningReplySchema>;
export type CleaningReply = typeof cleaningReplies.$inferSelect;

// HQ admin's on-site monthly monitoring visit — one record per branch per month,
// holding a growing list of (zone + photo + its own comment) entries from that visit
export const cleaningMonitoringFeedback = pgTable("cleaning_monitoring_feedback", {
  id: serial("id").primaryKey(),
  branch: text("branch").notNull(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  items: jsonb("items").$type<{ zone: string; photoUrl: string; comment: string | null; afterPhotoUrl?: string | null; createdAt?: string }[]>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCleaningMonitoringFeedbackSchema = createInsertSchema(cleaningMonitoringFeedback).omit({
  id: true,
  createdAt: true,
});

export type InsertCleaningMonitoringFeedback = z.infer<typeof insertCleaningMonitoringFeedbackSchema>;
export type CleaningMonitoringFeedback = typeof cleaningMonitoringFeedback.$inferSelect;

// Live "in-progress" snapshot of a cleaning zone being filled out right now — one row
// per (branch, zone), overwritten on every photo/status change so other staff/admin
// viewing that branch can see photos as they're uploaded, before the final submit.
// Cleared once the zone's real cleaningInspections record is submitted.
export const cleaningDrafts = pgTable("cleaning_drafts", {
  id: serial("id").primaryKey(),
  branch: text("branch").notNull(),
  zone: text("zone").notNull(),
  inspectionTime: text("inspection_time").notNull().default("오픈"),
  items: jsonb("items").$type<Record<string, CleaningItemData>>(),
  staffName: text("staff_name"), // 지금 작성 중인 사람 이름 — 새 점검 등록 코드 입력 시 받음
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertCleaningDraftSchema = createInsertSchema(cleaningDrafts).omit({
  id: true,
  updatedAt: true,
});

export type InsertCleaningDraft = z.infer<typeof insertCleaningDraftSchema>;
export type CleaningDraft = typeof cleaningDrafts.$inferSelect;

// 매뉴얼 가이드 for one cleaning item in one zone — BEST / WORST example photos the admin
// uploads, shown under the item on the store's 청소 점검 screen. One row per (zone, item).
export const cleaningItemGuides = pgTable("cleaning_item_guides", {
  id: serial("id").primaryKey(),
  zone: text("zone").notNull(),
  item: text("item").notNull(),
  bestPhotos: text("best_photos").array(),
  worstPhotos: text("worst_photos").array(),
  bestNote: text("best_note"),
  worstNote: text("worst_note"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertCleaningItemGuideSchema = createInsertSchema(cleaningItemGuides).omit({
  id: true,
  updatedAt: true,
});

export type InsertCleaningItemGuide = z.infer<typeof insertCleaningItemGuideSchema>;
export type CleaningItemGuide = typeof cleaningItemGuides.$inferSelect;

// 4-digit access code per branch — required before starting/editing that branch's checklists
export const branchAccessCodes = pgTable("branch_access_codes", {
  branch: text("branch").primaryKey(),
  code: text("code").notNull(),
});

export const insertBranchAccessCodeSchema = createInsertSchema(branchAccessCodes);
export type InsertBranchAccessCode = z.infer<typeof insertBranchAccessCodeSchema>;
export type BranchAccessCode = typeof branchAccessCodes.$inferSelect;

// Tracks when admin overrides an item's status (score change notifications for staff)
export const staffScoreNotifications = pgTable("staff_score_notifications", {
  id: serial("id").primaryKey(),
  targetType: text("target_type").notNull(), // 'vm' | 'cleaning'
  branch: text("branch").notNull(),
  checklistId: integer("checklist_id"),
  cleaningId: integer("cleaning_id"),
  itemName: text("item_name").notNull(),
  oldStatus: text("old_status"),
  newStatus: text("new_status").notNull(),
  product: text("product"),
  category: text("category"),
  guideType: text("guide_type"), // 'vm' | 'ad' | 'quality' — guide 알람에만 사용
  zone: text("zone"),
  inspectionTime: text("inspection_time"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type StaffScoreNotification = typeof staffScoreNotifications.$inferSelect;

// ── 전력량 (power meter) ─────────────────────────────────────────────────────
export { POWER_METER_BRANCHES, POWER_METER_NAMES, koreaToday } from "./power-meter";

// One row per branch per day: the reading of each meter, in order (index 0 = 1번 계량기).
// readingDate is the Korea-time calendar day, 'YYYY-MM-DD'. Saving again on the same day overwrites it.
export const powerMeterReadings = pgTable("power_meter_readings", {
  id: serial("id").primaryKey(),
  branch: text("branch").notNull(),
  readingDate: text("reading_date").notNull(),
  meters: jsonb("meters").$type<(number | null)[]>().notNull(), // null = not read yet that day
  staffName: text("staff_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("power_meter_readings_branch_date_idx").on(t.branch, t.readingDate)]);

export const insertPowerMeterReadingSchema = z.object({
  branch: z.string().min(1),
  readingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "날짜 형식이 올바르지 않습니다"),
  // A blank meter is null, so a store can save the meters it has read and fill the rest later.
  meters: z.array(z.number().finite().nonnegative("계량기 숫자는 0 이상이어야 합니다").nullable())
    .min(1).max(50)
    .refine(ms => ms.some(m => m != null), "계량기 숫자를 1개 이상 입력해주세요"),
  staffName: z.string().max(50).nullish(),
});

export type InsertPowerMeterReading = z.infer<typeof insertPowerMeterReadingSchema>;
export type PowerMeterReading = typeof powerMeterReadings.$inferSelect;

