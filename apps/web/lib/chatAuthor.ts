/** Someone's messages, in every room this page holds, under the name they go by
 *  now and without their picture: they deleted their account. */
export function renameAuthor<T>(byRoom: Record<string, T[]>, msg: any): Record<string, T[]> {
  const rid = String(msg?.roomId || "");
  const id = String(msg?.userId || "");
  const name = String(msg?.name || "");
  const list = byRoom[rid] as any[] | undefined;
  if (!list || !id || !name) return byRoom;
  return {
    ...byRoom,
    [rid]: list.map((m) => {
      const wrote = m?.user?.id === id;
      const quoted = m?.replyTo?.userId === id;
      if (!wrote && !quoted) return m;
      return {
        ...m,
        ...(wrote ? { user: { id, name, role: m.user.role } } : null),
        ...(quoted ? { replyTo: { ...m.replyTo, userName: name } } : null),
      };
    }),
  };
}
