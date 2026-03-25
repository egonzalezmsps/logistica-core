export async function getUserRegion(client, userId) {
  try {
    const result = await client.users.info({ user: userId });
    const name = (result.user.profile.display_name || result.user.real_name || '').toLowerCase();

    if (name.includes('(nayarit)')) {
      return 'nayarit';
    }

    // Default to puebla if '(nayarit)' is not found or '(puebla)' is explicitly there.
    return 'puebla';
  } catch (error) {
    console.error(`Error fetching user region for ${userId}:`, error);
    // Fallback to puebla in case of API error (or missing users:read scope)
    return 'puebla';
  }
}
