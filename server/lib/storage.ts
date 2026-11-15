export async function deleteMapObjects(
  bucket: R2Bucket,
  mapId: string,
): Promise<void> {
  const prefix = `maps/${mapId}/`;
  let cursor: string | undefined;

  do {
    const listed = await bucket.list({ prefix, cursor });
    if (listed.objects.length > 0) {
      await bucket.delete(listed.objects.map((object) => object.key));
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);

  await bucket.delete(`thumbs/${mapId}.png`);
}
