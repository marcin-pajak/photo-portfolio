/**
 * Keeps the resized photos (apps/web/public/media) between Netlify builds.
 *
 * Every Netlify build starts from a fresh checkout, and the resized photos are
 * a build product, not in git, so without this each deploy resized every photo
 * again. Restored files are not trusted blindly: each photo's folder records a
 * fingerprint of the original it was made from (packages/content/src/node/
 * images.ts), so `pnpm images` resizes exactly the photos whose original
 * changed and removes those of deleted photos.
 */
const MEDIA = 'apps/web/public/media';

export const onPreBuild = async ({utils}) => {
  const restored = await utils.cache.restore(MEDIA);
  console.log(restored ? `Restored resized photos from the previous build (${MEDIA}).` : `No resized photos cached yet: every photo will be resized once.`);
};

// After a successful build: what this build has is the starting point of the next.
export const onPostBuild = async ({utils}) => {
  const saved = await utils.cache.save(MEDIA);
  console.log(saved ? `Saved resized photos for the next build.` : `Resized photos were not saved (nothing at ${MEDIA}).`);
};
