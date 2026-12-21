import type { MiniApp, Request, Response, NextFunction } from "./http-shim";
import { storage, type CleaningInspectionFilters } from "./storage";
import { db } from "./db";
import { api } from "../shared/routes";
import { insertGuideSchema, insertProductSchema, insertCleaningSchema, insertCleaningMonitoringFeedbackSchema, insertCleaningDraftSchema, insertCleaningItemGuideSchema, staffScoreNotifications, insertPowerMeterReadingSchema, POWER_METER_BRANCHES, POWER_METER_NAMES, koreaToday } from "../shared/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { z } from "zod";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || "fallback-secret";

function verifyAdminToken(req: Request): boolean {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return false;
  try {
    jwt.verify(authHeader.slice(7), JWT_SECRET);
    return true;
  } catch {
    return false;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (verifyAdminToken(req)) {
    return next();
  }
  res.status(401).json({ message: "관리자 권한이 필요합니다." });
}

// Older records' /uploads/ photos are served as static files from public/uploads.
export function registerRoutes(app: MiniApp): void {

  // Admin auth routes
  app.post(api.admin.login.path, (req, res) => {
    const { password } = req.body;
    if (password === process.env.ADMIN_PASSWORD) {
      const token = jwt.sign({ isAdmin: true }, JWT_SECRET, { expiresIn: '7d' });
      res.json({ ok: true, token });
    } else {
      res.status(401).json({ message: "비밀번호가 올바르지 않습니다." });
    }
  });

  app.post(api.admin.logout.path, (_req, res) => {
    res.json({ ok: true });
  });

  app.get(api.admin.me.path, (req, res) => {
    res.json({ isAdmin: verifyAdminToken(req) });
  });

  // Guide routes (public read, admin write)
  app.get(api.guides.list.path, async (req, res) => {
    try {
      const guideList = await storage.getGuides();
      res.json(guideList);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get('/api/guides/product/:product/all', async (req, res) => {
    try {
      const year = req.query.year ? parseInt(req.query.year as string) : undefined;
      const month = req.query.month ? parseInt(req.query.month as string) : undefined;
      const guideList = await storage.getGuidesByProduct(decodeURIComponent(req.params.product), year, month);
      res.json(guideList);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get('/api/ad-guides', async (req, res) => {
    try {
      const products = await storage.getAllAdGuideProducts();
      res.json(products);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get('/api/guide-products', async (req, res) => {
    try {
      const year = req.query.year ? parseInt(req.query.year as string) : undefined;
      const month = req.query.month ? parseInt(req.query.month as string) : undefined;
      if (!year || !month) return res.status(400).json({ message: 'year and month required' });
      const products = await storage.getValidGuideProducts(year, month);
      res.json(products);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get('/api/ad-guides/:product/all', async (req, res) => {
    try {
      const year = req.query.year ? parseInt(req.query.year as string) : undefined;
      const month = req.query.month ? parseInt(req.query.month as string) : undefined;
      const guideList = await storage.getAdGuidesByProduct(decodeURIComponent(req.params.product), year, month);
      res.json(guideList);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get('/api/quality-guides/:product/all', async (req, res) => {
    try {
      const year = req.query.year ? parseInt(req.query.year as string) : undefined;
      const month = req.query.month ? parseInt(req.query.month as string) : undefined;
      const guideList = await storage.getQualityGuidesByProduct(decodeURIComponent(req.params.product), year, month);
      res.json(guideList);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get('/api/guides/product/:product', async (req, res) => {
    try {
      const storeType = req.query.storeType as string | undefined;
      const guide = await storage.getGuideByProduct(decodeURIComponent(req.params.product), storeType || null);
      if (!guide) return res.status(404).json({ message: "Guide not found" });
      res.json(guide);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post(api.guides.create.path, requireAdmin, async (req, res) => {
    try {
      const input = insertGuideSchema.parse(req.body);
      const guide = await storage.createGuide(input);
      // Notify all staff about the new guide
      await db.insert(staffScoreNotifications).values({
        targetType: 'guide',
        branch: 'all',
        itemName: guide.product,
        newStatus: 'new_guide',
        product: guide.product ?? null,
        category: guide.category ?? null,
        guideType: guide.guideType ?? null,
      });
      res.status(201).json(guide);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.put('/api/guides/:id', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const guide = await storage.updateGuide(id, req.body);
      if (!guide) return res.status(404).json({ message: "Guide not found" });
      // Notify all staff about the updated guide
      await db.insert(staffScoreNotifications).values({
        targetType: 'guide',
        branch: 'all',
        itemName: guide.product,
        newStatus: 'updated_guide',
        product: guide.product ?? null,
        category: guide.category ?? null,
        guideType: guide.guideType ?? null,
      });
      res.json(guide);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Guide notifications — public endpoint (staff use without branch auth)
  app.get('/api/guide-notifications', async (req, res) => {
    try {
      const notifs = await db.execute(sql`
        SELECT DISTINCT ON (product, guide_type)
          id,
          category,
          product,
          guide_type AS "guideType",
          item_name AS "itemName",
          new_status AS "newStatus",
          created_at AS "createdAt"
        FROM staff_score_notifications
        WHERE branch = 'all'
          AND target_type = 'guide'
          AND created_at > NOW() - INTERVAL '7 days'
          AND product IN (SELECT product FROM guides)
        ORDER BY product, guide_type, created_at DESC
      `);
      res.json(notifs.rows);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Guide export: download all guides as JSON
  app.get('/api/admin/guides/export', requireAdmin, async (req, res) => {
    try {
      const guideList = await storage.getGuides();
      res.setHeader('Content-Disposition', 'attachment; filename="guides-export.json"');
      res.json(guideList);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Guide import: upsert guides from JSON array (match by product key)
  app.post('/api/admin/guides/import', requireAdmin, async (req, res) => {
    try {
      const incoming: any[] = req.body;
      if (!Array.isArray(incoming)) return res.status(400).json({ message: "JSON 배열이 필요합니다" });
      const existing = await storage.getGuides();
      const existingMap = new Map(existing.map(g => [g.product, g.id]));
      let created = 0, updated = 0;
      for (const g of incoming) {
        const payload = {
          category: g.category,
          product: g.product,
          imageUrl: g.imageUrl ?? null,
          points: Array.isArray(g.points) ? g.points : [],
          items: Array.isArray(g.items) ? g.items : [],
        };
        if (existingMap.has(g.product)) {
          await storage.updateGuide(existingMap.get(g.product)!, payload);
          updated++;
        } else {
          await storage.createGuide(payload);
          created++;
        }
      }
      res.json({ created, updated, total: incoming.length });
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.delete('/api/guides/:id', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const guide = await storage.getGuide(id);
      if (guide) {
        await db.delete(staffScoreNotifications).where(
          and(
            eq(staffScoreNotifications.targetType, 'guide'),
            eq(staffScoreNotifications.product, guide.product)
          )
        );
      }
      await storage.deleteGuide(id);
      res.status(204).send();
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Product catalog routes (public read, admin write/delete)
  app.get('/api/products', async (req, res) => {
    try {
      const category = req.query.category as string;
      if (!category) return res.status(400).json({ message: "category required" });
      const list = await storage.getProductsByCategory(category);
      res.json(list);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post('/api/products', requireAdmin, async (req, res) => {
    try {
      const input = insertProductSchema.parse(req.body);
      const product = await storage.createProduct(input);
      res.status(201).json(product);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  // Upsert product file: find by category+groupName+productName, create if missing, then append fileUrl
  app.post('/api/products/upsert-file', requireAdmin, async (req, res) => {
    try {
      const { category, groupName, productName, fileUrl } = req.body as {
        category: string; groupName: string; productName?: string | null; fileUrl: string;
      };
      if (!category || !groupName || !fileUrl) return res.status(400).json({ message: "category, groupName, fileUrl required" });
      const pName = productName?.trim() || null;
      let product = await storage.getProductByName(category, groupName, pName);
      if (!product) {
        product = await storage.createProduct({ category, groupName, productName: pName });
      }
      const existing = (product.fileUrls as string[] | null) ?? [];
      if (!existing.includes(fileUrl)) existing.push(fileUrl);
      const updated = await storage.updateProductFiles(product.id, existing);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Set fileUrls for a product (replace entire array)
  app.patch('/api/products/:id/files', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { fileUrls } = req.body as { fileUrls: string[] };
      if (isNaN(id) || !Array.isArray(fileUrls)) return res.status(400).json({ message: "Invalid params" });
      const updated = await storage.updateProductFiles(id, fileUrls);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Find product by name (for VM download link)
  app.get('/api/products/find', async (req, res) => {
    try {
      const { category, groupName, productName } = req.query as Record<string, string>;
      if (!category || !groupName) return res.status(400).json({ message: "category and groupName required" });
      const product = await storage.getProductByName(category, groupName, productName || null);
      res.json(product ?? null);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.delete('/api/products/:id', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      await storage.deleteProduct(id);
      res.status(204).send();
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Cleaning inspection routes
  // Optional filters keep transfer down: from/to (ISO times) limit the period, lite=1 drops photos.
  app.get('/api/cleaning', async (req, res) => {
    try {
      const filters: CleaningInspectionFilters = {};
      if (req.query.branch) filters.branch = req.query.branch as string;
      if (req.query.date) filters.date = req.query.date as string;
      for (const key of ['from', 'to'] as const) {
        if (!req.query[key]) continue;
        const d = new Date(req.query[key] as string);
        if (isNaN(d.getTime())) return res.status(400).json({ message: `invalid ${key}` });
        filters[key] = d;
      }
      if (req.query.lite === '1') filters.lite = true;
      const rows = await storage.getCleaningInspections(filters);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post('/api/cleaning/check-photo-hash', async (req, res) => {
    try {
      const { hash } = req.body;
      if (!hash || typeof hash !== 'string') {
        return res.status(400).json({ message: 'hash is required' });
      }
      const match = await storage.findCleaningPhotoHash(hash);
      res.json({ duplicate: !!match, match: match ?? null });
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post('/api/cleaning', async (req, res) => {
    try {
      const input = insertCleaningSchema.parse(req.body);
      const { record, created } = await storage.upsertCleaningInspection(input);
      res.status(created ? 201 : 200).json(record);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  // Cleaning replies (thread - multiple per record)
  app.get('/api/cleaning/:id/replies', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const replies = await storage.getCleaningReplies(id);
      res.json(replies);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post('/api/cleaning/:id/replies', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { content, authorType, photoUrl, photoUrls } = req.body;
      if (!content || !authorType) return res.status(400).json({ message: "content and authorType required" });
      if (!['admin', 'staff'].includes(authorType)) return res.status(400).json({ message: "authorType must be admin or staff" });
      if (authorType === 'admin' && !verifyAdminToken(req)) {
        return res.status(401).json({ message: "관리자 권한이 필요합니다." });
      }
      const reply = await storage.addCleaningReply({ cleaningId: id, content, authorType, photoUrl: photoUrl ?? null, photoUrls: photoUrls ?? null });
      res.status(201).json(reply);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Admin: update a specific item's status in a cleaning inspection
  app.patch('/api/cleaning/:id/item-status', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { itemName, newStatus } = req.body;
      if (!itemName || !newStatus) return res.status(400).json({ message: "itemName and newStatus required" });
      if (!['ok', 'issue'].includes(newStatus)) return res.status(400).json({ message: "newStatus must be ok or issue" });
      const result = await storage.updateCleaningItemStatus(id, itemName, newStatus);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });


  app.delete('/api/cleaning/:id', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      await storage.deleteCleaningInspection(id);
      res.status(204).send();
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // HQ admin's monthly on-site monitoring visit feedback (once per branch per month)
  app.get('/api/cleaning-monitoring', async (req, res) => {
    try {
      const filters: { branch?: string; year?: number; month?: number } = {};
      if (req.query.branch) filters.branch = req.query.branch as string;
      if (req.query.year) filters.year = parseInt(req.query.year as string);
      if (req.query.month) filters.month = parseInt(req.query.month as string);
      const rows = await storage.getCleaningMonitoringFeedback(filters);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post('/api/cleaning-monitoring', requireAdmin, async (req, res) => {
    try {
      const input = insertCleaningMonitoringFeedbackSchema.parse(req.body);
      const record = await storage.upsertCleaningMonitoringFeedback(input);
      res.json(record);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  // Staff attaches an "after" (fixed) photo to one HQ monitoring feedback item — no admin required
  app.patch('/api/cleaning-monitoring/:id/item-after-photo', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { itemIndex, afterPhotoUrl } = req.body;
      if (typeof itemIndex !== 'number' || !afterPhotoUrl) {
        return res.status(400).json({ message: "itemIndex and afterPhotoUrl required" });
      }
      const result = await storage.addMonitoringAfterPhoto(id, itemIndex, afterPhotoUrl);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Live in-progress cleaning drafts — lets other staff/admin see photos as they're
  // uploaded, before the zone's final submit. No admin auth: staff write their own
  // branch's draft as they work.
  app.get('/api/cleaning-drafts', async (req, res) => {
    try {
      const branch = req.query.branch ? (req.query.branch as string) : undefined;
      const rows = await storage.getCleaningDrafts(branch);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post('/api/cleaning-drafts', async (req, res) => {
    try {
      const input = insertCleaningDraftSchema.parse(req.body);
      const record = await storage.upsertCleaningDraft(input);
      res.json(record);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.delete('/api/cleaning-drafts', async (req, res) => {
    try {
      const { branch, zone } = req.body;
      if (!branch || !zone) return res.status(400).json({ message: "branch and zone required" });
      await storage.deleteCleaningDraft(branch, zone);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // 매뉴얼 가이드 (BEST/WORST example photos) per cleaning zone + item. Anyone can read them
  // (store staff see them while checking); only admin can set them.
  app.get('/api/cleaning-guides', async (_req, res) => {
    try {
      res.json(await storage.getCleaningItemGuides());
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.put('/api/cleaning-guides', requireAdmin, async (req, res) => {
    try {
      const input = insertCleaningItemGuideSchema.parse(req.body);
      res.json(await storage.upsertCleaningItemGuide(input));
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.errors[0].message });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  // Branch access code verification (used to gate 새 점검 등록 / 점검 월별 피드백 per branch)
  app.post('/api/branch-code/verify', async (req, res) => {
    try {
      const { branch, code } = req.body;
      if (!branch || !code) return res.status(400).json({ message: "branch and code required" });
      const valid = await storage.verifyBranchAccessCode(branch, String(code));
      res.json({ valid });
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Resolve which branch a code belongs to (used by 새 점검 등록's code-only entry)
  app.post('/api/branch-code/lookup', async (req, res) => {
    try {
      const { code } = req.body;
      if (!code) return res.status(400).json({ message: "code required" });
      const branch = await storage.findBranchByAccessCode(String(code));
      res.json({ branch });
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Checklist routes
  app.get(api.checklists.list.path, async (req, res) => {
    const filtered = await storage.getChecklists({
      branch: req.query.branch ? String(req.query.branch) : undefined,
      category: req.query.category ? String(req.query.category) : undefined,
    });
    res.json(filtered);
  });

  app.get(api.checklists.get.path, async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ message: "Invalid ID" });
    }
    const checklist = await storage.getChecklist(id);
    if (!checklist) {
      return res.status(404).json({ message: "Checklist not found" });
    }
    res.json(checklist);
  });

  app.delete('/api/checklists/:id', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      await storage.deleteChecklist(id);
      res.status(204).send();
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.put('/api/checklists/:id', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const checklist = await storage.updateChecklist(id, { ...req.body, updatedAt: new Date() });
      if (!checklist) return res.status(404).json({ message: "Checklist not found" });
      res.json(checklist);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Admin comment on checklist
  app.patch('/api/checklists/:id/comment', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { adminComment } = req.body;
      const result = await storage.updateChecklist(id, { adminComment: adminComment ?? null } as any);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Field staff confirm comment on checklist
  app.patch('/api/checklists/:id/confirm', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const result = await storage.updateChecklist(id, { commentConfirmed: true } as any);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Field staff reply to admin comment on checklist (legacy single-reply)
  app.patch('/api/checklists/:id/reply', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { staffReply } = req.body;
      const result = await storage.updateChecklist(id, { staffReply: staffReply ?? null } as any);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Admin assign score to VM checklist
  app.patch('/api/checklists/:id/score', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { adminScore, adminItems } = req.body;
      if (adminScore === undefined || adminScore === null) {
        const result = await storage.updateChecklist(id, { adminScore: null, adminItems: null } as any);
        if (!result) return res.status(404).json({ message: "Not found" });
        return res.json(result);
      }
      const score = parseInt(adminScore);
      if (isNaN(score) || score < 0 || score > 100) return res.status(400).json({ message: "점수는 0~100 사이여야 합니다." });
      const result = await storage.updateChecklist(id, { adminScore: score, adminItems: adminItems ?? null } as any);
      if (!result) return res.status(404).json({ message: "Not found" });
      await db.insert(staffScoreNotifications).values({
        targetType: 'vm',
        branch: result.branch,
        checklistId: id,
        itemName: '점수 부여',
        newStatus: score.toString(),
        product: result.product,
        category: result.category,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.patch('/api/checklists/:id/ad-score', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { adAdminScore, adAdminItems } = req.body;
      if (adAdminScore === undefined || adAdminScore === null) {
        const result = await storage.updateChecklist(id, { adAdminScore: null, adAdminItems: null } as any);
        if (!result) return res.status(404).json({ message: "Not found" });
        return res.json(result);
      }
      const score = parseInt(adAdminScore);
      if (isNaN(score) || score < 0 || score > 100) return res.status(400).json({ message: "점수는 0~100 사이여야 합니다." });
      const result = await storage.updateChecklist(id, { adAdminScore: score, adAdminItems: adAdminItems ?? null } as any);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.patch('/api/checklists/:id/quality-score', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { qualityAdminScore, qualityAdminItems } = req.body;
      if (qualityAdminScore === undefined || qualityAdminScore === null) {
        const result = await storage.updateChecklist(id, { qualityAdminScore: null, qualityAdminItems: null } as any);
        if (!result) return res.status(404).json({ message: "Not found" });
        return res.json(result);
      }
      const score = parseInt(qualityAdminScore);
      if (isNaN(score) || score < 0 || score > 100) return res.status(400).json({ message: "점수는 0~100 사이여야 합니다." });
      const result = await storage.updateChecklist(id, { qualityAdminScore: score, qualityAdminItems: qualityAdminItems ?? null } as any);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Admin override individual VM item status (ok → notok or vice versa)
  app.patch('/api/checklists/:id/item-status', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { itemName, newStatus } = req.body;
      if (!itemName || !newStatus) return res.status(400).json({ message: "itemName and newStatus required" });
      if (!['excellent', 'average', 'poor', 'ok', 'notok'].includes(newStatus)) return res.status(400).json({ message: "newStatus must be excellent, average, poor, ok, or notok" });
      const result = await storage.updateChecklistItemStatus(id, itemName, newStatus);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Admin notifications — all staff replies across VM & cleaning
  app.get('/api/admin/notifications', requireAdmin, async (req, res) => {
    try {
      const notifications = await storage.getAdminNotifications();
      res.json(notifications);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Activity log — staff actions (submits + replies)
  app.get('/api/admin/activity-log', requireAdmin, async (req, res) => {
    try {
      const branch = req.query.branch as string | undefined;
      const branchFilter = branch && branch !== '전체' ? `AND branch = '${branch.replace(/'/g, "''")}'` : '';
      const result = await db.execute(sql`
        SELECT 'vm_submit' AS "activityType", branch, product AS description, category, NULL::text AS zone, NULL::text AS content, id AS "relatedId", created_at AS "createdAt"
        FROM checklists
        WHERE 1=1 ${sql.raw(branchFilter)}
        UNION ALL
        SELECT 'cleaning_submit', branch, zone AS description, NULL, zone, NULL, id, created_at
        FROM cleaning_inspections
        WHERE 1=1 ${sql.raw(branchFilter)}
        UNION ALL
        SELECT 'vm_reply', c.branch, c.product AS description, c.category, NULL, r.content, r.checklist_id, r.created_at
        FROM checklist_replies r
        JOIN checklists c ON c.id = r.checklist_id
        WHERE r.author_type = 'staff' ${sql.raw(branchFilter.replace('AND branch', 'AND c.branch'))}
        UNION ALL
        SELECT 'cleaning_reply', ci.branch, ci.zone AS description, NULL, ci.zone, r.content, r.cleaning_id, r.created_at
        FROM cleaning_replies r
        JOIN cleaning_inspections ci ON ci.id = r.cleaning_id
        WHERE r.author_type = 'staff' ${sql.raw(branchFilter.replace('AND branch', 'AND ci.branch'))}
        UNION ALL
        SELECT 'vm_edit' AS "activityType", branch, product AS description, category, NULL::text AS zone, NULL::text AS content, id AS "relatedId", updated_at AS "createdAt"
        FROM checklists
        WHERE updated_at IS NOT NULL ${sql.raw(branchFilter)}
        ORDER BY "createdAt" DESC
        LIMIT 200
      `);
      res.json(result.rows);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Staff notifications — admin feedback & replies for a specific branch
  app.get('/api/staff/notifications/:branch', async (req, res) => {
    try {
      const branch = req.params.branch?.trim();
      if (!branch) return res.status(400).json({ message: "branch required" });
      const notifications = await storage.getStaffNotifications(branch);
      res.json(notifications);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Thread replies for VM checklist
  app.get('/api/checklists/:id/replies', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const replies = await storage.getChecklistReplies(id);
      res.json(replies);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post('/api/checklists/:id/replies', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { content, authorType, photoUrl, photoUrls } = req.body;
      if (!content || !authorType) return res.status(400).json({ message: "content and authorType required" });
      if (!['admin', 'staff'].includes(authorType)) return res.status(400).json({ message: "authorType must be admin or staff" });
      if (authorType === 'admin' && !verifyAdminToken(req)) {
        return res.status(401).json({ message: "관리자 권한이 필요합니다." });
      }
      const reply = await storage.addChecklistReply({ checklistId: id, content, authorType, photoUrl: photoUrl ?? null, photoUrls: photoUrls ?? null });
      res.status(201).json(reply);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Admin comment on cleaning inspection
  app.patch('/api/cleaning/:id/comment', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { adminComment } = req.body;
      const result = await storage.updateCleaningInspection(id, { adminComment: adminComment ?? null });
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Field staff confirm comment on cleaning inspection
  app.patch('/api/cleaning/:id/confirm', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const result = await storage.updateCleaningInspection(id, { commentConfirmed: true });
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Field staff reply to admin comment on cleaning inspection
  app.patch('/api/cleaning/:id/reply', async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const { staffReply } = req.body;
      const result = await storage.updateCleaningInspection(id, { staffReply: staffReply ?? null } as any);
      if (!result) return res.status(404).json({ message: "Not found" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post(api.checklists.create.path, async (req, res) => {
    try {
      const input = api.checklists.create.input.parse(req.body);
      const checklist = await storage.createChecklist(input);
      res.status(201).json(checklist);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  // ── 전력량 ────────────────────────────────────────────────────────────────
  // Stores read their own recent readings (to prefill meter count / compare with yesterday);
  // admins read any range. Dates are Korea-time 'YYYY-MM-DD'.
  app.get('/api/power-meter', async (req, res) => {
    try {
      const { branch, from, to } = req.query;
      const isDate = (v?: string) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);
      if (!isDate(from) || !isDate(to)) return res.status(400).json({ message: "Invalid date" });
      if (!verifyAdminToken(req) && !branch) return res.status(400).json({ message: "branch is required" });
      res.json(await storage.getPowerMeterReadings({ branch, from, to }));
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Stores may save only today's reading and only if their branch has 전력량 turned on;
  // admins may save/correct any branch and day.
  app.put('/api/power-meter', async (req, res) => {
    try {
      const input = insertPowerMeterReadingSchema.parse(req.body);
      if (!verifyAdminToken(req)) {
        if (!POWER_METER_BRANCHES.includes(input.branch)) return res.status(403).json({ message: "이 점포는 전력량 입력이 열려 있지 않습니다" });
        if (input.readingDate !== koreaToday()) return res.status(403).json({ message: "오늘 날짜만 입력할 수 있습니다" });
        const fixed = POWER_METER_NAMES[input.branch];
        if (fixed && input.meters.length !== fixed.length) return res.status(400).json({ message: `계량기 ${fixed.length}개를 모두 입력해주세요` });
      }
      res.json(await storage.upsertPowerMeterReading(input));
    } catch (err) {
      if (err instanceof z.ZodError) res.status(400).json({ message: err.errors[0].message });
      else res.status(500).json({ message: "Internal server error" });
    }
  });

  app.delete('/api/power-meter/:id', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      if (!(await storage.deletePowerMeterReading(id))) return res.status(404).json({ message: "Not found" });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

}
