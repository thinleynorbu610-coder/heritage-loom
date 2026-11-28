This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Heritage Loom full-stack setup

The application uses Next.js for the frontend and an Express API backed by MongoDB.

1. Create a local environment file:

```powershell
Copy-Item .env.example .env
```

Set `MONGODB_URI` to a reachable local or Atlas MongoDB connection string. Replace `JWT_SECRET` with a unique random value before deployment.

2. Install dependencies:

```powershell
npm.cmd install
```

3. Ensure MongoDB is reachable, then run the API and frontend together:

```powershell
npm.cmd run dev:full
```

The frontend runs at `http://localhost:3000` and the API at `http://localhost:4000`.

Authentication, orders, seller inventory and settings, addresses, cart/wishlist sync, reviews, support messages, and admin reports use the Express API. Seller listings become visible in the shop after an admin approves them. The original curated catalog remains bundled with the frontend. Mobile banking is manual proof-of-payment and cash on delivery is not processed through an online payment gateway.

For separate terminals:

```powershell
npm.cmd run server
npm.cmd run dev
```

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
