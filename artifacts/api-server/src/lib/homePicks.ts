export type PickRef = { storyId: string; key: string };

type Story = {
  id: string;
  status: string | null;
  images: string[] | null;
  photographer: string | null;
  series: string | null;
};

// Keep stable references through reordering. Never store a signed URL or trust client credits.
export function parsePicks(input: unknown): PickRef[] | null {
  if (!Array.isArray(input) || input.length > 5) return null;
  const seen = new Set<string>();
  const picks: PickRef[] = [];
  for (const value of input) {
    const { storyId, key } = value ?? {};
    if (
      typeof storyId !== "string" ||
      !storyId ||
      storyId.length > 128 ||
      typeof key !== "string" ||
      !key ||
      key.length > 512 ||
      seen.has(key)
    )
      return null;
    seen.add(key);
    picks.push({ storyId, key });
  }
  return picks;
}

export function publishedPicks(refs: PickRef[], stories: Story[]) {
  return refs.flatMap(({ storyId, key }) => {
    const story = stories.find((s) => s.id === storyId);
    if (
      story?.status !== "published" ||
      !/\.(?:jpe?g|png|webp)$/i.test(key) ||
      !story.images?.includes(key) ||
      !story.photographer?.trim() ||
      !story.series?.trim()
    )
      return [];
    return [
      { storyId, key, photographer: story.photographer, series: story.series },
    ];
  });
}

// Remove only the affected story's invalid picks without reordering the others.
export function pruneStoryPicks(
  refs: PickRef[],
  storyId: string,
  story: Story | null,
) {
  const kept = publishedPicks(refs, story ? [story] : []);
  return refs.filter(
    (ref) =>
      ref.storyId !== storyId || kept.some((pick) => pick.key === ref.key),
  );
}
