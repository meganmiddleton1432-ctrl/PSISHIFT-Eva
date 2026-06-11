import { db } from './db';
import { siteAnalyticsTable, type InsertSiteAnalytics } from '@shared/schema';
import { eq, desc, sql, and, gte } from 'drizzle-orm';

export async function recordAnalyticsEvent(event: InsertSiteAnalytics) {
  try {
    await db.insert(siteAnalyticsTable).values(event);
  } catch (err) {
    console.error('[Analytics] Failed to record event:', err);
  }
}

function getTimeFilter(range: string) {
  const now = new Date();
  switch (range) {
    case '24h': return new Date(now.getTime() - 24 * 60 * 60 * 1000);
    case '7d': return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    case '30d': return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    default: return null;
  }
}

function withTime(since: Date | null, ...conditions: ReturnType<typeof eq>[]) {
  if (since) {
    return and(gte(siteAnalyticsTable.createdAt, since), ...conditions);
  }
  return conditions.length === 1 ? conditions[0] : and(...conditions);
}

export async function getAnalyticsSummary(range: string = '7d') {
  const since = getTimeFilter(range);

  const [
    sessionsResult,
    pageViewsResult,
    avgDurationResult,
    pageBreakdownResult,
    chatCountResult,
    activeNowResult,
    recentSessionsResult,
    hourlyResult,
    uniqueVisitorsResult,
    returningVisitorsResult,
    referrerRawResult,
    userAgentRawResult,
  ] = await Promise.all([
    db.select({ count: sql<number>`count(distinct ${siteAnalyticsTable.sessionId})` })
      .from(siteAnalyticsTable)
      .where(withTime(since)),

    db.select({ count: sql<number>`count(*)` })
      .from(siteAnalyticsTable)
      .where(withTime(since, eq(siteAnalyticsTable.eventType, 'page_view'))),

    db.select({ avg: sql<number>`coalesce(avg(${siteAnalyticsTable.sessionDuration}), 0)` })
      .from(siteAnalyticsTable)
      .where(withTime(since, eq(siteAnalyticsTable.eventType, 'session_end'))),

    db.select({
      page: siteAnalyticsTable.page,
      count: sql<number>`count(*)`,
    })
      .from(siteAnalyticsTable)
      .where(withTime(since, eq(siteAnalyticsTable.eventType, 'page_view')))
      .groupBy(siteAnalyticsTable.page)
      .orderBy(sql`count(*) desc`)
      .limit(20),

    db.select({ count: sql<number>`count(*)` })
      .from(siteAnalyticsTable)
      .where(withTime(since, eq(siteAnalyticsTable.eventType, 'chat_message'))),

    db.select({ count: sql<number>`count(distinct ${siteAnalyticsTable.sessionId})` })
      .from(siteAnalyticsTable)
      .where(and(
        gte(siteAnalyticsTable.createdAt, new Date(Date.now() - 5 * 60 * 1000)),
        eq(siteAnalyticsTable.eventType, 'session_start')
      )),

    db.select({
      sessionId: siteAnalyticsTable.sessionId,
      eventType: siteAnalyticsTable.eventType,
      page: siteAnalyticsTable.page,
      sessionDuration: siteAnalyticsTable.sessionDuration,
      createdAt: siteAnalyticsTable.createdAt,
    })
      .from(siteAnalyticsTable)
      .where(withTime(since))
      .orderBy(desc(siteAnalyticsTable.createdAt))
      .limit(200),

    db.select({
      hour: sql<string>`to_char(${siteAnalyticsTable.createdAt}, 'YYYY-MM-DD HH24')`,
      count: sql<number>`count(*)`,
    })
      .from(siteAnalyticsTable)
      .where(withTime(since))
      .groupBy(sql`to_char(${siteAnalyticsTable.createdAt}, 'YYYY-MM-DD HH24')`)
      .orderBy(sql`to_char(${siteAnalyticsTable.createdAt}, 'YYYY-MM-DD HH24') desc`)
      .limit(168),

    // Unique visitors: use coalesce(visitor_id, session_id) so old events
    // recorded BEFORE the visitor_id cookie was added (currently ~950 events
    // in production with NULL visitor_id) still contribute one unique count
    // per session instead of being silently dropped. Without this fallback,
    // a site that just added visitor tracking shows artificially low counts
    // for windows that include pre-tracking traffic.
    db.select({ count: sql<number>`count(distinct coalesce(${siteAnalyticsTable.visitorId}, ${siteAnalyticsTable.sessionId}))` })
      .from(siteAnalyticsTable)
      .where(withTime(since)),

    // Returning visitors: visitors (real visitor_id required, since we can't
    // tell across sessions for null-visitor events) who have more than one
    // distinct session in the window.
    db.select({ count: sql<number>`count(*)` })
      .from(
        db.select({ visitorId: siteAnalyticsTable.visitorId })
          .from(siteAnalyticsTable)
          .where(and(
            sql`${siteAnalyticsTable.visitorId} is not null`,
            ...(since ? [gte(siteAnalyticsTable.createdAt, since)] : [])
          ))
          .groupBy(siteAnalyticsTable.visitorId)
          .having(sql`count(distinct ${siteAnalyticsTable.sessionId}) > 1`)
          .as('returning_visitors')
      ),

    db.select({
      referrer: siteAnalyticsTable.referrer,
      count: sql<number>`count(*)`,
    })
      .from(siteAnalyticsTable)
      .where(withTime(since))
      .groupBy(siteAnalyticsTable.referrer)
      .orderBy(sql`count(*) desc`),

    db.select({
      userAgent: siteAnalyticsTable.userAgent,
      count: sql<number>`count(*)`,
    })
      .from(siteAnalyticsTable)
      .where(withTime(since))
      .groupBy(siteAnalyticsTable.userAgent)
      .orderBy(sql`count(*) desc`),
  ]);

  const sessionMap = new Map<string, { duration: number | null; pages: Set<string>; startTime: Date; events: { eventType: string; page: string; time: Date }[] }>();
  for (const row of recentSessionsResult) {
    if (!sessionMap.has(row.sessionId)) {
      sessionMap.set(row.sessionId, { duration: null, pages: new Set(), startTime: row.createdAt, events: [] });
    }
    const entry = sessionMap.get(row.sessionId)!;
    entry.pages.add(row.page);
    entry.events.push({ eventType: row.eventType, page: row.page, time: row.createdAt });
    if (row.eventType === 'session_end' && row.sessionDuration != null) {
      entry.duration = row.sessionDuration;
    }
    if (row.createdAt < entry.startTime) {
      entry.startTime = row.createdAt;
    }
  }

  const recentSessions = Array.from(sessionMap.entries())
    .slice(0, 20)
    .map(([sid, data]) => ({
      sessionId: sid.slice(0, 8) + '...',
      duration: data.duration,
      pages: Array.from(data.pages),
      startTime: data.startTime.toISOString(),
      // Per-session event timeline so the analytics page can expand a row and
      // show what actually happened in that session, ordered oldest first.
      events: data.events
        .slice()
        .sort((a, b) => a.time.getTime() - b.time.getTime())
        .map(e => ({ eventType: e.eventType, page: e.page, time: e.time.toISOString() })),
    }));

  const referrerMap = new Map<string, number>();
  for (const row of referrerRawResult) {
    let source = 'Direct';
    if (row.referrer && row.referrer.trim() !== '') {
      try {
        const url = new URL(row.referrer);
        source = url.hostname;
        if (source.endsWith('.picard.replit.dev')) {
          source = 'replit-dev';
        }
      } catch {
        source = row.referrer;
      }
    }
    referrerMap.set(source, (referrerMap.get(source) || 0) + Number(row.count));
  }
  const referrerBreakdown = Array.from(referrerMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([source, count]) => ({ source, count }));

  const deviceCounts = { Mobile: 0, Tablet: 0, Desktop: 0 };
  for (const row of userAgentRawResult) {
    const ua = row.userAgent || '';
    const count = Number(row.count);
    if (/iPad|Tablet/i.test(ua)) {
      deviceCounts.Tablet += count;
    } else if (/Mobile|Android|iPhone/i.test(ua)) {
      deviceCounts.Mobile += count;
    } else {
      deviceCounts.Desktop += count;
    }
  }
  const deviceBreakdown = Object.entries(deviceCounts)
    .map(([device, count]) => ({ device, count }))
    .filter(d => d.count > 0);

  const topUserAgents = userAgentRawResult
    .filter(r => r.userAgent && r.userAgent.trim() !== '')
    .slice(0, 5)
    .map(r => ({
      userAgent: (r.userAgent || '').length > 80 ? (r.userAgent || '').slice(0, 80) + '...' : (r.userAgent || ''),
      count: Number(r.count),
    }));

  return {
    totalSessions: Number(sessionsResult[0]?.count ?? 0),
    totalPageViews: Number(pageViewsResult[0]?.count ?? 0),
    averageSessionDuration: Math.round(Number(avgDurationResult[0]?.avg ?? 0)),
    pageBreakdown: pageBreakdownResult.map(r => ({ page: r.page, count: Number(r.count) })),
    chatMessages: Number(chatCountResult[0]?.count ?? 0),
    activeNow: Number(activeNowResult[0]?.count ?? 0),
    recentSessions,
    hourlyActivity: hourlyResult.map(r => ({ hour: r.hour, count: Number(r.count) })).reverse(),
    uniqueVisitors: Number(uniqueVisitorsResult[0]?.count ?? 0),
    returningVisitors: Number(returningVisitorsResult[0]?.count ?? 0),
    referrerBreakdown,
    deviceBreakdown,
    topUserAgents,
  };
}
