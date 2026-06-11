import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BarChart3, Users, Clock, Eye, MessageSquare, Activity, ArrowLeft, UserCheck, Globe, Smartphone, ChevronRight } from 'lucide-react';
import { Link } from 'wouter';

type AnalyticsSummary = {
  totalSessions: number;
  totalPageViews: number;
  averageSessionDuration: number;
  pageBreakdown: { page: string; count: number }[];
  chatMessages: number;
  activeNow: number;
  uniqueVisitors: number;
  returningVisitors: number;
  recentSessions: { sessionId: string; duration: number | null; pages: string[]; startTime: string; events: { eventType: string; page: string; time: string }[] }[];
  hourlyActivity: { hour: string; count: number }[];
  referrerBreakdown: { source: string; count: number }[];
  deviceBreakdown: { device: string; count: number }[];
};

const RANGES = ['24h', '7d', '30d', 'all'] as const;

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
}

function formatEventType(type: string): string {
  switch (type) {
    case 'page_view': return 'Page view';
    case 'session_start': return 'Session start';
    case 'session_end': return 'Session end';
    case 'chat_message': return 'Chat message';
    case 'interaction': return 'Interaction';
    default: return type;
  }
}

function formatHour(hour: string): string {
  const parts = hour.split(' ');
  if (parts.length < 2) return hour;
  const h = parseInt(parts[1], 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}${ampm}`;
}

export default function Analytics() {
  const [range, setRange] = useState<string>('7d');
  const [expandedSession, setExpandedSession] = useState<string | null>(null);

  const { data, isLoading } = useQuery<AnalyticsSummary>({
    queryKey: ['/api/analytics/summary', range],
    queryFn: async () => {
      // cache: 'no-store' so toggling between 7d/30d/24h always hits the
      // server fresh — without it, some browsers return stale responses
      // from the disk cache and every range looks like the same number.
      const res = await fetch(`/api/analytics/summary?range=${range}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to fetch analytics');
      return res.json();
    },
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const maxPageCount = data ? Math.max(...data.pageBreakdown.map(p => p.count), 1) : 1;
  const maxHourlyCount = data ? Math.max(...data.hourlyActivity.map(h => h.count), 1) : 1;
  const maxReferrerCount = data?.referrerBreakdown ? Math.max(...data.referrerBreakdown.map(r => r.count), 1) : 1;
  const maxDeviceCount = data?.deviceBreakdown ? Math.max(...data.deviceBreakdown.map(d => d.count), 1) : 1;

  return (
    <div className="min-h-screen bg-background p-4 md:p-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <Link href="/">
          <Button variant="ghost" size="icon" data-testid="button-back">
            <ArrowLeft />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold text-foreground" data-testid="text-analytics-title">
          Site Analytics
        </h1>
        <div className="flex gap-1 ml-auto flex-wrap">
          {RANGES.map(r => (
            <Button
              key={r}
              variant={range === r ? 'default' : 'outline'}
              size="sm"
              onClick={() => { setRange(r); setExpandedSession(null); }}
              data-testid={`button-range-${r}`}
            >
              {r}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[...Array(7)].map((_, i) => (
            <Card key={i}>
              <CardContent className="p-4">
                <div className="h-4 bg-muted rounded animate-pulse mb-2 w-20" />
                <div className="h-8 bg-muted rounded animate-pulse w-16" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                  <Activity className="w-4 h-4" />
                  <span>Active Now</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-bold" data-testid="text-active-now">{data.activeNow}</span>
                  {data.activeNow > 0 && <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                  <Users className="w-4 h-4" />
                  <span>Sessions</span>
                </div>
                <span className="text-2xl font-bold" data-testid="text-total-sessions">{data.totalSessions}</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                  <Users className="w-4 h-4" />
                  <span>Unique Visitors</span>
                </div>
                <span className="text-2xl font-bold" data-testid="text-unique-visitors">{data.uniqueVisitors}</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                  <UserCheck className="w-4 h-4" />
                  <span>Returning</span>
                </div>
                <span className="text-2xl font-bold" data-testid="text-returning-visitors">{data.returningVisitors}</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                  <Clock className="w-4 h-4" />
                  <span>Avg Duration</span>
                </div>
                <span className="text-2xl font-bold" data-testid="text-avg-duration">{formatDuration(data.averageSessionDuration)}</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                  <Eye className="w-4 h-4" />
                  <span>Page Views</span>
                </div>
                <span className="text-2xl font-bold" data-testid="text-total-pageviews">{data.totalPageViews}</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                  <MessageSquare className="w-4 h-4" />
                  <span>Chat Messages</span>
                </div>
                <span className="text-2xl font-bold" data-testid="text-chat-messages">{data.chatMessages}</span>
              </CardContent>
            </Card>
          </div>

          <div className="grid md:grid-cols-2 gap-4 mb-6">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <BarChart3 className="w-4 h-4" /> Pages
                </CardTitle>
              </CardHeader>
              <CardContent>
                {data.pageBreakdown.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No page views yet</p>
                ) : (
                  <div className="space-y-2">
                    {data.pageBreakdown.map(p => (
                      <div key={p.page} className="flex items-center gap-2" data-testid={`row-page-${p.page}`}>
                        <span className="text-sm font-mono w-24 truncate shrink-0">{p.page}</span>
                        <div className="flex-1 h-5 bg-muted rounded-md overflow-hidden">
                          <div
                            className="h-full bg-primary/70 rounded-md transition-all"
                            style={{ width: `${(p.count / maxPageCount) * 100}%` }}
                          />
                        </div>
                        <span className="text-sm text-muted-foreground w-8 text-right shrink-0">{p.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Activity className="w-4 h-4" /> Hourly Activity
                </CardTitle>
              </CardHeader>
              <CardContent>
                {data.hourlyActivity.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No activity yet</p>
                ) : (
                  <div className="flex items-end gap-px h-32">
                    {data.hourlyActivity.slice(-48).map((h, i) => (
                      <div
                        key={i}
                        className="flex-1 bg-primary/60 rounded-t-sm min-w-[3px] transition-all hover:bg-primary"
                        style={{ height: `${Math.max((h.count / maxHourlyCount) * 100, 2)}%` }}
                        title={`${h.hour}: ${h.count} events`}
                      />
                    ))}
                  </div>
                )}
                {data.hourlyActivity.length > 0 && (
                  <div className="flex justify-between mt-1">
                    <span className="text-xs text-muted-foreground">
                      {data.hourlyActivity.length > 0 ? formatHour(data.hourlyActivity[Math.max(0, data.hourlyActivity.length - 48)].hour) : ''}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {data.hourlyActivity.length > 0 ? formatHour(data.hourlyActivity[data.hourlyActivity.length - 1].hour) : ''}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid md:grid-cols-2 gap-3 mb-6">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Globe className="w-4 h-4" /> Traffic Sources
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!data.referrerBreakdown || data.referrerBreakdown.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No referrer data yet</p>
                ) : (
                  <div className="space-y-2">
                    {data.referrerBreakdown.map(r => (
                      <div key={r.source} className="flex items-center gap-2" data-testid={`row-referrer-${r.source}`}>
                        <span className="text-sm font-mono w-32 truncate shrink-0">{r.source}</span>
                        <div className="flex-1 h-5 bg-muted rounded-md overflow-hidden">
                          <div
                            className="h-full bg-primary/70 rounded-md transition-all"
                            style={{ width: `${(r.count / maxReferrerCount) * 100}%` }}
                          />
                        </div>
                        <span className="text-sm text-muted-foreground w-8 text-right shrink-0">{r.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Smartphone className="w-4 h-4" /> Devices
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!data.deviceBreakdown || data.deviceBreakdown.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No device data yet</p>
                ) : (
                  <div className="space-y-2">
                    {data.deviceBreakdown.map(d => (
                      <div key={d.device} className="flex items-center gap-2" data-testid={`row-device-${d.device}`}>
                        <span className="text-sm font-mono w-20 shrink-0">{d.device}</span>
                        <div className="flex-1 h-5 bg-muted rounded-md overflow-hidden">
                          <div
                            className="h-full bg-primary/70 rounded-md transition-all"
                            style={{ width: `${(d.count / maxDeviceCount) * 100}%` }}
                          />
                        </div>
                        <span className="text-sm text-muted-foreground w-8 text-right shrink-0">{d.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4" /> Recent Sessions
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.recentSessions.length === 0 ? (
                <p className="text-muted-foreground text-sm">No sessions yet</p>
              ) : (
                <div className="space-y-1">
                  <div className="grid grid-cols-4 text-xs text-muted-foreground font-medium pb-1 border-b gap-2">
                    <span>Session</span>
                    <span>Duration</span>
                    <span>Pages</span>
                    <span>Time</span>
                  </div>
                  {data.recentSessions.map((s, i) => {
                    const isOpen = expandedSession === s.sessionId;
                    return (
                      <div key={i}>
                        <button
                          type="button"
                          onClick={() => setExpandedSession(isOpen ? null : s.sessionId)}
                          className="w-full grid grid-cols-4 text-sm py-1 gap-2 text-left items-center rounded-md hover-elevate cursor-pointer"
                          data-testid={`button-session-${i}`}
                          aria-expanded={isOpen}
                        >
                          <span className="font-mono text-xs flex items-center gap-1">
                            <ChevronRight className={`w-3 h-3 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                            {s.sessionId}
                          </span>
                          <span>{s.duration != null ? formatDuration(s.duration) : 'active'}</span>
                          <span className="truncate text-muted-foreground">{s.pages.join(', ')}</span>
                          <span className="text-muted-foreground text-xs">
                            {new Date(s.startTime).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="ml-4 my-2 border-l-2 border-muted pl-3 space-y-1" data-testid={`detail-session-${i}`}>
                            {s.events.length === 0 ? (
                              <p className="text-xs text-muted-foreground">No event detail recorded for this session.</p>
                            ) : (
                              s.events.map((e, j) => (
                                <div key={j} className="flex items-center gap-2 text-xs" data-testid={`event-session-${i}-${j}`}>
                                  <span className="text-muted-foreground w-20 shrink-0">
                                    {new Date(e.time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                  </span>
                                  <span className="font-medium w-28 shrink-0">{formatEventType(e.eventType)}</span>
                                  <span className="font-mono text-muted-foreground truncate">{e.page}</span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
