// Retrieve current username—executed in live environment
export async function getUsername(): Promise<string> {
  const user = await client.v2.me();
  return user.data.username;
}