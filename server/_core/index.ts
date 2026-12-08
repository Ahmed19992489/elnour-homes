import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { sdk } from "./sdk";
import { openAccountNotificationStream } from "../notificationStream";
import { serveStatic, setupVite } from "./vite";
import * as db from "../db";
import { productUrl } from "../../shared/productUtils";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // Serve uploaded images directly from database
  app.get(["/api/uploads/:id", "/uploads/:id"], async (req, res) => {
    try {
      const rawId = req.params.id.split(".")[0];
      const id = parseInt(rawId, 10);
      if (isNaN(id)) {
        return res.status(400).send("Invalid image id");
      }
      const media = await db.getUploadedMediaById(id);
      if (!media) {
        return res.status(404).send("Image not found");
      }
      const base64Data = media.data.replace(/^data:[^;]+;base64,/, "");
      const buffer = Buffer.from(base64Data, "base64");
      res.setHeader("Content-Type", media.contentType || "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable");
      res.setHeader("Content-Length", buffer.length);
      return res.end(buffer);
    } catch (err) {
      console.error("[Media] Error serving uploaded media:", err);
      return res.status(500).send("Server error");
    }
  });

  registerStorageProxy(app);
  registerOAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  app.get("/api/notifications/stream", async (req, res) => {
    try {
      const user = await sdk.authenticateRequest(req);
      if (!user) return res.status(401).json({ error: "authentication_required" });
      openAccountNotificationStream(req, res, user.id);
    } catch {
      res.status(401).json({ error: "authentication_required" });
    }
  });

  // Dynamic sitemap + llms.txt — generated from the live catalog on every
  // request, so they are always current (no stale static file, no rebuild
  // needed when a product is added or edited). Registered BEFORE serveStatic
  // so they are not swallowed by the SSR catch-all.
  const SITE_ORIGIN = process.env.CANONICAL_ORIGIN || "https://elnourhomes.com";
  const xmlEsc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fmtDate = (d: Date | string | null | undefined) => {
    if (!d) return "";
    try {
      return new Date(d).toISOString().slice(0, 10);
    } catch {
      return "";
    }
  };
  app.get("/sitemap.xml", async (_req, res) => {
    try {
      const [products, categories] = await Promise.all([
        db.getActiveProducts(),
        db.getActiveCategories(),
      ]);
      const urls: string[] = [];
      const staticPages: [string, string, string][] = [
        ["", "daily", "1.0"],
        ["products", "daily", "0.9"],
        ["work", "weekly", "0.7"],
        ["offers", "weekly", "0.7"],
        ["about", "monthly", "0.6"],
        ["story", "monthly", "0.6"],
        ["contact", "monthly", "0.6"],
        ["privacy", "yearly", "0.3"],
        ["terms", "yearly", "0.3"],
        ["returns", "yearly", "0.3"],
      ];
      for (const [p, freq, prio] of staticPages) {
        urls.push(
          `<url><loc>${SITE_ORIGIN}/${p}</loc><changefreq>${freq}</changefreq><priority>${prio}</priority></url>`
        );
      }
      for (const c of categories) {
        const lastmod = fmtDate(c.updatedAt);
        urls.push(
          `<url><loc>${SITE_ORIGIN}/products/${xmlEsc(c.slug)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}<changefreq>weekly</changefreq><priority>0.8</priority></url>`
        );
      }
      for (const p of products) {
        const lastmod = fmtDate(p.updatedAt);
        urls.push(
          `<url><loc>${SITE_ORIGIN}${xmlEsc(productUrl(p))}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}<changefreq>weekly</changefreq><priority>0.8</priority></url>`
        );
      }
      res
        .type("application/xml")
        .set("Cache-Control", "public, max-age=3600")
        .send(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`
        );
    } catch (err) {
      console.error("[Sitemap] failed:", err);
      res.status(500).send("Sitemap unavailable");
    }
  });
  app.get("/llms.txt", async (_req, res) => {
    try {
      const [products, categories] = await Promise.all([
        db.getActiveProducts(),
        db.getActiveCategories(),
      ]);
      const lines: string[] = [
        "# Elnour Home — النور هوم",
        "",
        "> Elnour Home (النور هوم) is an Egyptian brand designing and manufacturing premium steel furniture, wall decor and metal solutions since 1980. Family business, factory in Alexandria (no showroom — factory visits only).",
        "",
        "## Pages",
        "",
        `- [Home](${SITE_ORIGIN}/)`,
        `- [Catalog](${SITE_ORIGIN}/products)`,
        `- [Our work](${SITE_ORIGIN}/work)`,
        `- [Offers](${SITE_ORIGIN}/offers)`,
        `- [About](${SITE_ORIGIN}/about)`,
        `- [Our story](${SITE_ORIGIN}/story)`,
        `- [Contact](${SITE_ORIGIN}/contact)`,
        "",
        "## Categories",
        "",
        ...categories.map((c) => `- [${c.nameAr}](${SITE_ORIGIN}/products/${c.slug})`),
        "",
        "## Products",
        "",
        ...products.map(
          (p) => `- [${p.nameAr || p.name}](${SITE_ORIGIN}${productUrl(p)})`
        ),
        "",
        "## Contact",
        "",
        "- Sales & orders (WhatsApp): 01114323218",
        "- After-sales / customer service: 01118182424",
        "- Facebook: https://www.facebook.com/profile.php?id=1279778485472651",
        "- Instagram: https://www.instagram.com/elnourforsteel",
        `- Website: ${SITE_ORIGIN}`,
        "",
        "## Notes",
        "",
        "- Prices are in EGP. Delivery and installation are free in Alexandria; 7–10 working days after agreement.",
        "- Steel products are made-to-measure in many cases; partitions, doors, gates and staircases need on-site measurement.",
      ];
      res
        .type("text/plain; charset=utf-8")
        .set("Cache-Control", "public, max-age=3600")
        .send(lines.join("\n"));
    } catch (err) {
      console.error("[llms.txt] failed:", err);
      res.status(500).send("Unavailable");
    }
  });

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
