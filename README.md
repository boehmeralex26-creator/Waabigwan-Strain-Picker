# Waabigwan Strain Picker — V3 (Netlify + Functions)

**What’s new**
- Two separate MULTI-SELECT dropdowns: **Flavors** and **Effects** (common options included).
- **Multi-category** selection — pick any mix of Flower, Pre-rolls, Carts, Edibles and we fetch+rank them together.
- Clear numeric sliders with normalized scoring and effective mix preview.
- Reliable kiosk endpoints per store.

**Deploy (GitHub → Netlify)**
1) Push these files (folder contents) to a GitHub repo.
2) In Netlify: Add new site → Import from Git → pick repo → Deploy (no build command).
3) Visit your site, pick **store** and **one or more categories**, choose flavors/effects, then **Load & Rank**.

Tip: enable the optional scheduled function in `netlify.toml` to pre-warm cache daily.
