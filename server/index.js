require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const { MongoClient } = require("mongodb");

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "15mb" }));

const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const dbName = process.env.MONGODB_DB || "heritage_loom";
if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be configured in production");
}
const jwtSecret = process.env.JWT_SECRET || "development-only-change-me";
const port = Number(process.env.PORT || 4000);

let db;

const demoAccounts = {
  customer: { id: "usr-1", name: "Tenzin Norbu", email: "tenzin@example.bt", phone: "17 12 34 56", role: "customer" },
  admin: { id: "usr-7", name: "Admin Team", email: "admin@heritageloom.bt", role: "admin" },
};

function tokenFor(user) {
  return jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: "30d" });
}

async function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Authentication required" });
  let payload;
  try {
    payload = jwt.verify(token, jwtSecret);
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
  req.user = await db.collection("users").findOne({ id: payload.sub });
  if (!req.user) return res.status(401).json({ error: "Session user not found" });
  if (req.user.role === "artisan" && req.user.artisanApplication?.status !== "approved") {
    return res.status(403).json({ error: "Your artisan application must be approved before you can sign in" });
  }
  next();
}

function collection(name) {
  return db.collection(name);
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: "Access denied" });
    next();
  };
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/contact", async (req, res) => {
  const { name, email, topic, message } = req.body;
  if (typeof name !== "string" || name.trim().length < 2 ||
      typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email.trim()) ||
      typeof message !== "string" || message.trim().length < 10) {
    return res.status(400).json({ error: "Enter your name, a valid email, and a message of at least 10 characters" });
  }
  const contactMessage = {
    id: `msg-${Date.now()}`,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    topic: ["order", "commission", "selling", "other"].includes(topic) ? topic : "other",
    message: message.trim(),
    status: "new",
    createdAt: new Date().toISOString(),
  };
  await collection("contactMessages").insertOne(contactMessage);
  res.status(201).json({ message: "Your message has been received" });
});

app.post("/api/auth/login-role", async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(404).json({ error: "Demo login is unavailable in production" });
  }
  const user = demoAccounts[req.body.role];
  if (!user) return res.status(400).json({ error: "Invalid role" });
  await collection("users").updateOne({ id: user.id }, { $set: user }, { upsert: true });
  res.json({ user, token: tokenFor(user) });
});

app.post("/api/auth/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = req.body.password;
  if (!email || typeof password !== "string") {
    return res.status(400).json({ error: "Email and password are required" });
  }
  const record = await collection("users").findOne({ email });
  if (!record?.passwordHash || !(await bcrypt.compare(password, record.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  if (record.role === "artisan" && record.artisanApplication?.status !== "approved") {
    return res.status(403).json({
      error: record.artisanApplication?.status === "rejected"
        ? "Your artisan application was not approved"
        : "Your artisan application is awaiting admin approval",
    });
  }
  const { _id, passwordHash, ...user } = record;
  res.json({ user, token: tokenFor(user) });
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, phone, role = "customer", password, artisanApplication } = req.body;
  if (typeof name !== "string" || name.trim().length < 2 || typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Name, email, and password are required" });
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: "Enter a valid email address" });
  }
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });
  if (!["customer", "artisan"].includes(role)) {
    return res.status(400).json({ error: "Invalid account role" });
  }
  if (role === "artisan" &&
      (!artisanApplication ||
        typeof artisanApplication.region !== "string" ||
        !artisanApplication.region.trim() ||
        typeof artisanApplication.craft !== "string" ||
        !artisanApplication.craft.trim() ||
        typeof artisanApplication.about !== "string" ||
        artisanApplication.about.trim().length < 20)) {
    return res.status(400).json({ error: "Complete the artisan application before submitting" });
  }
  const user = {
    id: `usr-${randomUUID()}`,
    name: name.trim(),
    email: normalizedEmail,
    phone,
    role,
    artisanId: role === "artisan" ? `art-${randomUUID()}` : undefined,
  };
  const record = {
    ...user,
    passwordHash: await bcrypt.hash(password, 12),
    createdAt: new Date().toISOString(),
    ...(role === "artisan" && artisanApplication
      ? {
          artisanApplication: {
            region: String(artisanApplication.region || ""),
            craft: String(artisanApplication.craft || ""),
            about: String(artisanApplication.about || ""),
            status: "pending",
          },
        }
      : {}),
  };
  try {
    await collection("users").insertOne(record);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: "An account with this email already exists" });
    throw error;
  }
  if (role === "artisan") {
    return res.status(201).json({ user, pendingApproval: true });
  }
  res.status(201).json({ user, token: tokenFor(user) });
});

app.get("/api/auth/me", auth, (req, res) => {
  const { passwordHash, _id, ...user } = req.user;
  res.json({ user });
});

app.patch("/api/auth/me", auth, async (req, res) => {
  const patch = {};
  for (const key of ["name", "email", "phone"]) {
    if (req.body[key] !== undefined) patch[key] = req.body[key];
  }
  await collection("users").updateOne({ id: req.user.id }, { $set: patch });
  const user = await collection("users").findOne({ id: req.user.id });
  const { passwordHash, _id, ...safeUser } = user;
  res.json({ user: safeUser });
});

app.get("/api/cart", auth, async (req, res) => {
  res.json({ items: await collection("carts").findOne({ userId: req.user.id }).then((cart) => cart?.items || []) });
});

app.put("/api/cart", auth, async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  await collection("carts").updateOne({ userId: req.user.id }, { $set: { items } }, { upsert: true });
  res.json({ items });
});

app.get("/api/wishlist", auth, async (req, res) => {
  const record = await collection("wishlists").findOne({ userId: req.user.id });
  res.json({ ids: record?.ids || [] });
});

app.put("/api/wishlist", auth, async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  await collection("wishlists").updateOne({ userId: req.user.id }, { $set: { ids } }, { upsert: true });
  res.json({ ids });
});

app.get("/api/orders", auth, async (req, res) => {
  const orders = await collection("orders").find({ userId: req.user.id }).sort({ placedAt: -1 }).toArray();
  res.json({ orders });
});

app.get("/api/orders/track/:number", async (req, res) => {
  const number = req.params.number.replace(/^#/, "");
  const escapedNumber = number.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const order = await collection("orders").findOne({ number: { $regex: `^${escapedNumber}$`, $options: "i" } });
  if (!order) return res.status(404).json({ error: "Order not found" });
  res.json({
    order: {
      number: order.number,
      status: order.status,
      paymentVerification: order.paymentVerification,
      placedAt: order.placedAt,
      estimatedDelivery: order.estimatedDelivery,
      history: order.history,
    },
  });
});

app.get("/api/admin/orders", auth, requireRole("admin"), async (_req, res) => {
  const orders = await collection("orders").find({}).sort({ placedAt: -1 }).toArray();
  res.json({ orders });
});

app.post("/api/orders", auth, async (req, res) => {
  const isCod = req.body.paymentMethod === "cash-on-delivery";
  if (!["cash-on-delivery", "mobile-banking"].includes(req.body.paymentMethod) ||
      !Array.isArray(req.body.lines) || req.body.lines.length === 0 ||
      !Number.isFinite(req.body.subtotal) || req.body.subtotal < 0) {
    return res.status(400).json({ error: "Provide valid order items, subtotal, and payment method" });
  }
  const platformSettings = await collection("settings").findOne({ key: "platform" });
  const deliveryFee = platformSettings?.value?.deliveryFee ?? 150;
  const freeThreshold = platformSettings?.value?.freeThreshold ?? 5000;
  const delivery = req.body.subtotal >= freeThreshold ? 0 : deliveryFee;
  const today = new Date().toISOString().slice(0, 10);
  const count = await collection("orders").countDocuments();
  const order = {
    id: `ord-${Date.now()}`,
    number: `HL-${today.slice(0, 4)}-${String(count + 1).padStart(4, "0")}`,
    customerName: req.body.customerName,
    customerId: req.user.id,
    lines: req.body.lines,
    subtotal: req.body.subtotal,
    delivery,
    total: req.body.subtotal + delivery,
    status: "placed",
    paymentMethod: req.body.paymentMethod,
    paymentVerification: isCod ? "not-required" : "awaiting-verification",
    paymentProof: req.body.paymentProof,
    address: req.body.address,
    placedAt: today,
    estimatedDelivery: new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10),
    history: [{ status: "placed", date: today }],
  };
  await collection("orders").insertOne({ ...order, userId: req.user.id });
  res.status(201).json({ order });
});

app.patch("/api/orders/:orderId/confirm", auth, async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Admin access required" });
  const today = new Date().toISOString().slice(0, 10);
  const result = await collection("orders").findOneAndUpdate(
    { id: req.params.orderId, status: "placed" },
    { $set: { status: "paid", paymentVerification: "verified" }, $push: { history: { status: "paid", date: today } } },
    { returnDocument: "after" },
  );
  if (!result) return res.status(404).json({ error: "Placed order not found" });
  res.json({ order: result });
});

app.get("/api/seller/orders", auth, requireRole("artisan"), async (req, res) => {
  const orders = await collection("orders").find({ "lines.artisanId": req.user.artisanId }).sort({ placedAt: -1 }).toArray();
  const userIds = [...new Set(orders.map((order) => order.userId))];
  const customers = await collection("users").find({ id: { $in: userIds } }).project({ id: 1, name: 1, email: 1 }).toArray();
  const customerById = new Map(customers.map((customer) => [customer.id, customer]));
  const sellerOrders = orders.flatMap((order) => {
    const customer = customerById.get(order.userId);
    const status = order.status === "placed" ? "pending" : order.status === "preparing" ? "paid" : order.status;
    return order.lines
      .filter((line) => line.artisanId === req.user.artisanId)
      .map((line) => ({
        id: `${order.id}:${line.productId}`,
        orderId: order.id,
        number: order.number,
        customer: customer?.name || order.customerName,
        recipient: order.address?.fullName || order.customerName,
        customerEmail: customer?.email || "",
        productId: line.productId,
        quantity: line.quantity,
        total: line.unitPrice * line.quantity,
        date: order.placedAt,
        status,
        dzongkhag: order.address?.dzongkhag || "",
        paymentMethod: order.paymentMethod,
        paymentRef: order.paymentProof?.transactionNumber || "",
        paymentProof: order.paymentProof,
        paymentVerification: order.paymentVerification,
      }));
  });
  res.json({ orders: sellerOrders });
});

app.patch("/api/seller/orders/:orderId/status", auth, requireRole("artisan"), async (req, res) => {
  const { status } = req.body;
  if (!["paid", "shipped", "delivered", "cancelled"].includes(status)) {
    return res.status(400).json({ error: "Invalid order status" });
  }
  const order = await collection("orders").findOne({
    id: req.params.orderId,
    "lines.artisanId": req.user.artisanId,
  });
  if (!order) return res.status(404).json({ error: "Seller order not found" });
  const allowed = {
    placed: ["paid", "cancelled"],
    paid: ["shipped", "cancelled"],
    preparing: ["shipped", "cancelled"],
    shipped: ["delivered"],
  };
  if (!allowed[order.status]?.includes(status)) {
    return res.status(409).json({ error: `Cannot move order from ${order.status} to ${status}` });
  }
  const today = new Date().toISOString().slice(0, 10);
  const update = {
    status,
    ...(status === "paid" ? { paymentVerification: "verified" } : {}),
  };
  await collection("orders").updateOne(
    { id: order.id },
    { $set: update, $push: { history: { status, date: today } } },
  );
  res.json({ success: true });
});

app.patch("/api/seller/orders/:orderId/payment-proof", auth, requireRole("artisan"), async (req, res) => {
  if (req.body.decision !== "rejected") return res.status(400).json({ error: "Invalid payment decision" });
  const result = await collection("orders").updateOne(
    { id: req.params.orderId, status: "placed", "lines.artisanId": req.user.artisanId },
    { $set: { paymentVerification: "rejected" } },
  );
  if (!result.matchedCount) return res.status(404).json({ error: "Pending seller order not found" });
  res.json({ success: true });
});

app.get("/api/submissions", auth, async (req, res) => {
  const query = req.user.role === "admin" ? {} : { artisanId: req.user.artisanId };
  const submissions = await collection("submissions").find(query).sort({ createdAt: -1 }).toArray();
  res.json({ submissions });
});

app.post("/api/submissions", auth, async (req, res) => {
  if (req.user.role !== "artisan") return res.status(403).json({ error: "Artisan access required" });
  const input = req.body;
  const categories = ["handwoven-textiles", "gho-kira", "jewellery", "paintings", "woodwork", "handicrafts"];
  const regions = ["thimphu", "paro", "punakha", "bumthang", "trongsa", "mongar", "trashigang"];
  const types = ["Clothing", "Accessories", "Home & Living", "Wall Art", "Jewellery"];
  const validImages = (images) => Array.isArray(images) && images.length > 0 && images.length <= 4 &&
    images.every((image) => image && typeof image.src === "string" && /^data:image\/jpeg;base64,/.test(image.src) && typeof image.alt === "string");
  if (!input || typeof input.name !== "string" || input.name.trim().length < 3 ||
      typeof input.summary !== "string" || input.summary.trim().length < 20 ||
      !Number.isFinite(input.price) || input.price <= 0 ||
      !Number.isInteger(input.stock) || input.stock < 0 ||
      !categories.includes(input.category) || !regions.includes(input.region) || !types.includes(input.type) ||
      !Array.isArray(input.materials) || input.materials.length === 0 ||
      typeof input.techniqueName !== "string" || input.techniqueName.trim().length < 2 ||
      typeof input.culturalSignificance !== "string" || input.culturalSignificance.trim().length < 10 ||
      !validImages(input.images)) {
    return res.status(400).json({ error: "Provide valid product details, pricing, stock, and at least one image" });
  }
  const slug = input.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "product";
  const product = {
    id: `prd-sub-${randomUUID()}`,
    slug: `${slug}-${randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    price: input.price,
    category: input.category,
    type: input.type,
    artisanId: req.user.artisanId,
    region: input.region,
    materials: input.materials,
    technique: { name: input.techniqueName, description: input.techniqueName },
    story: input.summary,
    culturalSignificance: input.culturalSignificance,
    summary: input.summary,
    rating: 0,
    reviewCount: 0,
    images: input.images,
    stock: input.stock,
    createdAt: new Date().toISOString().slice(0, 10),
    status: (await collection("settings").findOne({ key: "platform" }))?.value?.autoApprove === true ? "active" : "pending",
  };
  await collection("submissions").insertOne(product);
  res.status(201).json({ product });
});

app.patch("/api/submissions/:productId", auth, async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Admin access required" });
  const status = req.body.status;
  if (!["active", "rejected"].includes(status)) return res.status(400).json({ error: "Invalid status" });
  const result = await collection("submissions").findOneAndUpdate({ id: req.params.productId }, { $set: { status } }, { returnDocument: "after" });
  if (!result) return res.status(404).json({ error: "Submission not found" });
  res.json({ product: result });
});

app.put("/api/submissions/:productId", auth, requireRole("artisan"), async (req, res) => {
  const product = await collection("submissions").findOne({ id: req.params.productId, artisanId: req.user.artisanId });
  if (!product) return res.status(404).json({ error: "Product not found" });
  const allowed = ["name", "summary", "price", "stock", "category", "type", "region", "materials", "culturalSignificance", "images"];
  const updates = Object.fromEntries(allowed.filter((key) => req.body[key] !== undefined).map((key) => [key, req.body[key]]));
  if (req.body.techniqueName !== undefined) {
    if (typeof req.body.techniqueName !== "string" || req.body.techniqueName.trim().length < 2) {
      return res.status(400).json({ error: "Provide a valid product technique" });
    }
    updates.technique = { name: req.body.techniqueName, description: req.body.techniqueName };
  }
  if (updates.price !== undefined && (!Number.isFinite(updates.price) || updates.price <= 0) ||
      updates.stock !== undefined && (!Number.isInteger(updates.stock) || updates.stock < 0)) {
    return res.status(400).json({ error: "Price and stock must be valid positive amounts" });
  }
  if (updates.images !== undefined && (!Array.isArray(updates.images) || updates.images.length === 0 ||
      updates.images.length > 4 || !updates.images.every((image) => image && typeof image.src === "string" &&
        /^data:image\/jpeg;base64,/.test(image.src) && typeof image.alt === "string"))) {
    return res.status(400).json({ error: "Provide one to four valid product images" });
  }
  await collection("submissions").updateOne({ id: product.id }, { $set: updates });
  const updated = await collection("submissions").findOne({ id: product.id });
  res.json({ product: updated });
});

app.delete("/api/submissions/:productId", auth, requireRole("artisan"), async (req, res) => {
  const result = await collection("submissions").deleteOne({ id: req.params.productId, artisanId: req.user.artisanId });
  if (!result.deletedCount) return res.status(404).json({ error: "Product not found" });
  res.status(204).end();
});

app.get("/api/catalog/artisans", async (_req, res) => {
  const users = await collection("users")
    .find({ role: "artisan", "artisanApplication.status": "approved" })
    .project({ _id: 0, artisanId: 1, name: 1, artisanApplication: 1, artisanVerified: 1 })
    .sort({ createdAt: -1 })
    .toArray();
  const artisanIds = users.map((user) => user.artisanId).filter(Boolean);
  if (!artisanIds.length) return res.json({ artisans: [] });

  const [profiles, activeProducts] = await Promise.all([
    collection("artisanProfiles").find({ artisanId: { $in: artisanIds } }).project({ _id: 0, artisanId: 1, name: 1, specialty: 1, region: 1, village: 1, story: 1 }).toArray(),
    collection("submissions").find({ artisanId: { $in: artisanIds }, status: "active" }).project({ artisanId: 1 }).toArray(),
  ]);
  const profilesById = new Map(profiles.map((profile) => [profile.artisanId, profile]));
  const productCounts = new Map();
  for (const product of activeProducts) {
    productCounts.set(product.artisanId, (productCounts.get(product.artisanId) || 0) + 1);
  }
  res.json({
    artisans: users.map((user) => {
      const profile = profilesById.get(user.artisanId);
      const application = user.artisanApplication || {};
      const story = profile?.story || application.about || "";
      return {
        id: user.artisanId,
        slug: user.artisanId,
        name: profile?.name || user.name,
        region: profile?.region || application.region || "",
        village: profile?.village || "",
        specialty: profile?.specialty || application.craft || "Artisan",
        craftTypes: application.craft ? [application.craft] : [],
        portrait: "",
        shortIntro: story,
        verified: Boolean(user.artisanVerified),
        productCount: productCounts.get(user.artisanId) || 0,
      };
    }),
  });
});

app.get("/api/catalog/artisans/:artisanId", async (req, res) => {
  const user = await collection("users").findOne(
    { artisanId: req.params.artisanId, role: "artisan", "artisanApplication.status": "approved" },
    { projection: { _id: 0, artisanId: 1, name: 1, artisanApplication: 1, artisanVerified: 1, createdAt: 1 } },
  );
  if (!user) return res.status(404).json({ error: "Artisan profile not found" });

  const [profile, products] = await Promise.all([
    collection("artisanProfiles").findOne({ artisanId: user.artisanId }, { projection: { _id: 0, artisanId: 0 } }),
    collection("submissions").find({ artisanId: user.artisanId, status: "active" }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
  ]);
  const application = user.artisanApplication || {};
  const name = profile?.name || user.name;
  const story = profile?.story || application.about || "";
  res.json({
    artisan: {
      id: user.artisanId,
      slug: user.artisanId,
      name,
      region: profile?.region || application.region || "",
      village: profile?.village || "",
      specialty: profile?.specialty || application.craft || "Artisan",
      craftTypes: application.craft ? [application.craft] : [],
      portrait: profile?.photo || "",
      shortIntro: story,
      story,
      verified: Boolean(user.artisanVerified),
      joined: user.createdAt?.slice(0, 10) || "",
      productCount: products.length,
    },
    products: products.map((product) => ({
      ...product,
      artisanName: name,
      artisanVerified: Boolean(user.artisanVerified),
    })),
  });
});

app.get("/api/catalog/products", async (_req, res) => {
  const products = await collection("submissions").find({ status: "active" }).project({ _id: 0 }).sort({ createdAt: -1 }).toArray();
  const artisanIds = [...new Set(products.map((product) => product.artisanId))];
  const [users, profiles] = await Promise.all([
    collection("users").find({ artisanId: { $in: artisanIds } }).project({ artisanId: 1, name: 1, artisanVerified: 1 }).toArray(),
    collection("artisanProfiles").find({ artisanId: { $in: artisanIds } }).project({ artisanId: 1, name: 1 }).toArray(),
  ]);
  const usersByArtisanId = new Map(users.map((user) => [user.artisanId, user]));
  const profilesByArtisanId = new Map(profiles.map((profile) => [profile.artisanId, profile]));
  res.json({
    products: products.map((product) => {
      const artisan = usersByArtisanId.get(product.artisanId);
      const profile = profilesByArtisanId.get(product.artisanId);
      return { ...product, artisanName: profile?.name || artisan?.name || "Heritage Loom artisan", artisanVerified: Boolean(artisan?.artisanVerified) };
    }),
  });
});

app.get("/api/catalog/products/:slug", async (req, res) => {
  const product = await collection("submissions").findOne(
    { slug: req.params.slug, status: "active" },
    { projection: { _id: 0 } },
  );
  if (!product) return res.status(404).json({ error: "Product not found" });
  const artisan = await collection("users").findOne(
    { artisanId: product.artisanId },
    { projection: { _id: 0, name: 1, artisanVerified: 1 } },
  );
  const profile = await collection("artisanProfiles").findOne(
    { artisanId: product.artisanId },
    { projection: { _id: 0, name: 1 } },
  );
  res.json({
    product: { ...product, artisanName: profile?.name || artisan?.name || "Heritage Loom artisan", artisanVerified: Boolean(artisan?.artisanVerified) },
  });
});

app.get("/api/seller/reviews", auth, requireRole("artisan"), async (req, res) => {
  const products = await collection("submissions").find({ artisanId: req.user.artisanId }).project({ id: 1 }).toArray();
  const productIds = products.map((product) => product.id);
  const reviews = productIds.length
    ? await collection("reviews").find({ productId: { $in: productIds }, status: { $in: ["pending", "approved"] } }).sort({ date: -1 }).toArray()
    : [];
  res.json({ reviews });
});

app.patch("/api/seller/reviews/:reviewId/reply", auth, requireRole("artisan"), async (req, res) => {
  const reply = typeof req.body.reply === "string" ? req.body.reply.trim() : "";
  if (reply.length < 2 || reply.length > 1000) return res.status(400).json({ error: "Reply must be between 2 and 1000 characters" });
  const products = await collection("submissions").find({ artisanId: req.user.artisanId }).project({ id: 1 }).toArray();
  const productIds = products.map((product) => product.id);
  const result = await collection("reviews").updateOne(
    { id: req.params.reviewId, productId: { $in: productIds }, status: { $in: ["pending", "approved"] } },
    { $set: { sellerReply: reply, sellerRepliedAt: new Date().toISOString() } },
  );
  if (!result.matchedCount) return res.status(404).json({ error: "Review not found for this storefront" });
  res.json({ success: true });
});

app.get("/api/seller/moderation", auth, requireRole("artisan"), async (req, res) => {
  const user = await collection("users").findOne({ id: req.user.id });
  res.json({
    policyAcknowledgedAt: user.policyAcknowledgedAt || null,
    certificationRequestedAt: user.certificationRequestedAt || null,
    artisanVerified: Boolean(user.artisanVerified),
  });
});

app.post("/api/seller/moderation/acknowledge", auth, requireRole("artisan"), async (req, res) => {
  const policyAcknowledgedAt = new Date().toISOString();
  await collection("users").updateOne({ id: req.user.id }, { $set: { policyAcknowledgedAt } });
  res.json({ policyAcknowledgedAt });
});

app.post("/api/seller/moderation/certification-request", auth, requireRole("artisan"), async (req, res) => {
  if (req.user.artisanVerified) return res.status(409).json({ error: "This artisan account is already verified" });
  const certificationRequestedAt = new Date().toISOString();
  await collection("users").updateOne({ id: req.user.id }, { $set: { certificationRequestedAt } });
  res.status(202).json({ certificationRequestedAt });
});

app.get("/api/reviews", async (req, res) => {
  if (typeof req.query.productId !== "string") return res.status(400).json({ error: "Product id is required" });
  const reviews = await collection("reviews").find({
    productId: req.query.productId,
    status: { $in: ["pending", "approved"] },
  }).sort({ date: -1 }).toArray();
  res.json({ reviews });
});

app.post("/api/reviews", auth, requireRole("customer"), async (req, res) => {
  const { productId, rating, title, body } = req.body;
  if (typeof productId !== "string" || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
      typeof title !== "string" || title.trim().length < 3 ||
      typeof body !== "string" || body.trim().length < 10) {
    return res.status(400).json({ error: "Provide a product, rating, review title, and review text" });
  }
  const review = {
    id: `rev-${Date.now()}`,
    productId,
    author: req.user.name,
    location: "Bhutan",
    rating,
    title: title.trim(),
    body: body.trim(),
    date: new Date().toISOString().slice(0, 10),
    verifiedPurchase: false,
    authorId: req.user.id,
    status: "approved",
  };
  await collection("reviews").insertOne(review);
  res.status(201).json({ review });
});

app.get("/api/admin/reviews", auth, requireRole("admin"), async (_req, res) => {
  const reviews = await collection("reviews").find({}).sort({ date: -1 }).toArray();
  res.json({ reviews });
});

app.patch("/api/admin/reviews/:reviewId", auth, requireRole("admin"), async (req, res) => {
  const { status } = req.body;
  if (!["approved", "rejected", "flagged"].includes(status)) {
    return res.status(400).json({ error: "Invalid review status" });
  }
  const result = await collection("reviews").findOneAndUpdate(
    { id: req.params.reviewId },
    { $set: { status } },
    { returnDocument: "after" },
  );
  if (!result) return res.status(404).json({ error: "Review not found" });
  res.json({ review: result });
});

app.delete("/api/admin/reviews/:reviewId", auth, requireRole("admin"), async (req, res) => {
  const result = await collection("reviews").deleteOne({ id: req.params.reviewId });
  if (!result.deletedCount) return res.status(404).json({ error: "Review not found" });
  res.status(204).end();
});

app.get("/api/admin/users", auth, requireRole("admin"), async (_req, res) => {
  const users = await collection("users").find({ role: { $ne: "admin" } }).project({ passwordHash: 0 }).sort({ createdAt: -1 }).toArray();
  const mapped = await Promise.all(users.map(async (user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    joined: user.createdAt || "",
    orders: await collection("orders").countDocuments({ userId: user.id }),
    status: user.status || "active",
  })));
  res.json({ users: mapped });
});

app.get("/api/admin/artisan-applications", auth, requireRole("admin"), async (_req, res) => {
  const users = await collection("users").find({ role: "artisan", artisanApplication: { $exists: true } }).toArray();
  res.json({
    applications: users.map((user) => ({
      id: user.id,
      userId: user.id,
      name: user.name,
      location: user.artisanApplication.region,
      craft: user.artisanApplication.craft,
      appliedOn: user.createdAt?.slice(0, 10) || "",
      status: user.artisanApplication.status,
      note: user.artisanApplication.about,
    })),
  });
});

app.patch("/api/admin/artisan-applications/:userId", auth, requireRole("admin"), async (req, res) => {
  const { status } = req.body;
  if (!["approved", "rejected"].includes(status)) return res.status(400).json({ error: "Invalid application status" });
  const result = await collection("users").updateOne(
    { id: req.params.userId, role: "artisan", artisanApplication: { $exists: true } },
    { $set: { "artisanApplication.status": status, artisanVerified: status === "approved" } },
  );
  if (!result.matchedCount) return res.status(404).json({ error: "Application not found" });
  res.json({ success: true });
});

app.get("/api/admin/settings", auth, requireRole("admin"), async (_req, res) => {
  const settings = await collection("settings").findOne({ key: "platform" });
  res.json({ settings: settings?.value || { deliveryFee: 150, freeThreshold: 5000, autoApprove: false } });
});

app.get("/api/settings/public", async (_req, res) => {
  const settings = await collection("settings").findOne({ key: "platform" });
  const value = settings?.value || { deliveryFee: 150, freeThreshold: 5000 };
  res.json({ deliveryFee: value.deliveryFee, freeThreshold: value.freeThreshold });
});

app.put("/api/admin/settings", auth, requireRole("admin"), async (req, res) => {
  const { deliveryFee, freeThreshold, autoApprove } = req.body;
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0 ||
      !Number.isFinite(freeThreshold) || freeThreshold < 0 ||
      typeof autoApprove !== "boolean") {
    return res.status(400).json({ error: "Invalid platform settings" });
  }
  const value = { deliveryFee, freeThreshold, autoApprove };
  await collection("settings").updateOne({ key: "platform" }, { $set: { value } }, { upsert: true });
  res.json({ settings: value });
});

app.get("/api/seller/settings", auth, requireRole("artisan"), async (req, res) => {
  const settings = await collection("sellerSettings").findOne({ artisanId: req.user.artisanId });
  res.json({ settings: settings?.value || { notify: { orders: true, messages: true, marketing: false }, payout: "" } });
});

app.put("/api/seller/settings", auth, requireRole("artisan"), async (req, res) => {
  const { notify, payout } = req.body;
  if (!notify || typeof notify.orders !== "boolean" || typeof notify.messages !== "boolean" ||
      typeof notify.marketing !== "boolean" || typeof payout !== "string") {
    return res.status(400).json({ error: "Invalid seller settings" });
  }
  const value = { notify, payout };
  await collection("sellerSettings").updateOne({ artisanId: req.user.artisanId }, { $set: { value } }, { upsert: true });
  res.json({ settings: value });
});

app.get("/api/admin/reports", auth, requireRole("admin"), async (_req, res) => {
  const [users, artisans, orders, products, pendingSubmissions, reviews, datedOrders] = await Promise.all([
    collection("users").countDocuments({}),
    collection("users").countDocuments({ role: "artisan" }),
    collection("orders").countDocuments({}),
    collection("submissions").countDocuments({ status: "active" }),
    collection("submissions").countDocuments({ status: "pending" }),
    collection("reviews").countDocuments({}),
    collection("orders").find({}).project({ placedAt: 1 }).toArray(),
  ]);
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - (5 - index));
    const key = date.toISOString().slice(0, 7);
    return { key, month: date.toLocaleString("en", { month: "short", timeZone: "UTC" }), value: 0 };
  });
  const monthByKey = new Map(months.map((month) => [month.key, month]));
  for (const order of datedOrders) {
    const month = monthByKey.get(String(order.placedAt).slice(0, 7));
    if (month) month.value += 1;
  }
  res.json({
    stats: { users, artisans, orders, products, pendingSubmissions, reviews },
    monthlyOrders: months.map(({ month, value }) => ({ month, value })),
  });
});

app.get("/api/addresses", auth, async (req, res) => {
  const record = await collection("addresses").findOne({ userId: req.user.id });
  res.json({ addresses: record?.addresses || [] });
});

app.put("/api/addresses", auth, async (req, res) => {
  const addresses = Array.isArray(req.body.addresses) ? req.body.addresses : [];
  await collection("addresses").updateOne({ userId: req.user.id }, { $set: { addresses } }, { upsert: true });
  res.json({ addresses });
});

app.get("/api/seller/profile", auth, async (req, res) => {
  if (req.user.role !== "artisan") return res.status(403).json({ error: "Artisan access required" });
  const profile = await collection("artisanProfiles").findOne(
    { artisanId: req.user.artisanId },
    { projection: { _id: 0, artisanId: 0 } },
  );
  const application = req.user.artisanApplication || {};
  res.json({
    profile: {
      name: profile?.name || req.user.name,
      specialty: profile?.specialty || application.craft || "",
      region: profile?.region || application.region || "",
      village: profile?.village || "",
      story: profile?.story || application.about || "",
      photo: profile?.photo || null,
    },
  });
});

app.put("/api/seller/profile", auth, async (req, res) => {
  if (req.user.role !== "artisan") return res.status(403).json({ error: "Artisan access required" });
  const { name, specialty, region, village, story, photo } = req.body || {};
  if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 80 ||
      typeof specialty !== "string" || specialty.trim().length < 2 || specialty.trim().length > 120 ||
      typeof region !== "string" || !region.trim() || region.length > 64 ||
      typeof village !== "string" || village.length > 120 ||
      typeof story !== "string" || story.length > 4000 ||
      !(photo === null || (typeof photo === "string" && photo.length <= 4 * 1024 * 1024 &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)))) {
    return res.status(400).json({ error: "Provide valid profile details and a compressed JPEG photo" });
  }
  const profile = {
    artisanId: req.user.artisanId,
    name: name.trim(),
    specialty: specialty.trim(),
    region: region.trim(),
    village: village.trim(),
    story: story.trim(),
    photo,
  };
  await collection("artisanProfiles").updateOne({ artisanId: req.user.artisanId }, { $set: profile }, { upsert: true });
  res.json({ profile: { name: profile.name, specialty: profile.specialty, region: profile.region, village: profile.village, story: profile.story, photo: profile.photo } });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

async function start() {
  const client = new MongoClient(mongoUri);
  await client.connect();
  db = client.db(dbName);
  await Promise.all([
    collection("users").createIndex({ email: 1 }, { unique: true, sparse: true }),
    collection("users").createIndex({ id: 1 }, { unique: true }),
    collection("orders").createIndex({ userId: 1, placedAt: -1 }),
  ]);
  app.listen(port, "0.0.0.0", () => console.log(`Heritage Loom API listening on http://localhost:${port}`));
}

start().catch((error) => {
  console.error("Failed to start Heritage Loom API:", error);
  process.exit(1);
});
