// The front page's styles (NewsFeed.tsx, StoryCard.tsx, news/StoryThread.tsx).
// Joined to the office skin after the floor's own (components/officeSkinCss.ts).

export const OFFICE_FEED_CSS = `
/* ============ THE NEWS FEED ============ */
.ofc-front{display:flex;flex-direction:column;height:100%;min-height:0;gap:10px}
.ofc-front .ofc-feed{flex:1 1 0;min-height:0}
.ofc-feed{display:flex;flex-direction:column;gap:10px;min-width:0;container-type:inline-size}
.ofc-feed-head,.ofc-feed-list > *,.ofc-doors.ofc-front-doors{width:100%;max-width:820px;margin-left:auto;margin-right:auto;box-sizing:border-box}
.ofc-feed-head{display:flex;align-items:center;gap:12px;flex-shrink:0}
.ofc-feed-tabs{display:flex;gap:4px}
html[data-office-skin] .ofc-feed-tabs button{padding:8px 18px;cursor:pointer;font-size:14.5px;font-weight:600;line-height:1.1;color:rgba(163,180,202,.9);
  background:transparent;border:1px solid var(--o-2c4e7c)}
html[data-office-skin] .ofc-feed-tabs button:hover{color:rgba(236,242,250,.95);border-color:color-mix(in srgb,var(--o-c6a15b) 45%,transparent)}
html[data-office-skin] .ofc-feed-tabs button.is-on{color:var(--o-d9b878);border-color:var(--o-d9b878);background:color-mix(in srgb,var(--o-c6a15b) 12%,transparent)}
.ofc-feed-day{margin-left:auto;font-size:13px;color:rgba(163,180,202,.85);white-space:nowrap}
.ofc-feed-list{display:flex;flex-direction:column;gap:10px;min-width:0}
.ofc-feed-list > *{flex-shrink:0}
.ofc-front .ofc-feed-list{flex:1 1 0;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;padding-right:2px}
html[data-office-skin] .ofc-feed-fresh{position:sticky;top:0;z-index:3;width:auto;padding:7px 16px;cursor:pointer;font-size:12.5px;font-weight:600;
  color:#1a1408;border:0;background:linear-gradient(180deg,var(--o-d9b878),var(--o-c6a15b));box-shadow:0 8px 20px rgba(0,0,0,.4)}
.ofc-feed-more{justify-content:center;min-height:40px}
.ofc-feed-note{margin-top:2px;margin-bottom:6px;font-size:11.5px;line-height:1.5;color:rgba(163,180,202,.72);text-align:center}
html[data-office-skin] .ofc-feed-note a{color:rgba(203,214,228,.9);text-decoration:underline;text-underline-offset:2px}

/* ---- a story ---- */
.ofc-news-top{display:flex;gap:16px;padding:14px 16px 8px}
.ofc-news-main{flex:1;min-width:0}
html[data-office-skin] a.ofc-news-pic{order:2;flex:0 0 172px;align-self:flex-start;display:block;overflow:hidden;aspect-ratio:3/2;
  border:1px solid color-mix(in srgb,var(--o-2c4e7c) 90%,transparent);background:var(--o-0a1d35)}
.ofc-news-pic img{display:block;width:100%;height:100%;object-fit:cover;transition:transform .5s ease}
.ofc-news-pic:hover img{transform:scale(1.03)}
.ofc-news-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 7px;font-size:12px;line-height:1.5;color:rgba(163,180,202,.85)}
.ofc-news-meta b{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;font-weight:700;color:var(--topic,var(--o-d9b878))}
.ofc-news-meta i{font-style:normal}
.ofc-news-meta > :not(:last-child)::after{content:"\\00b7";margin-left:7px;font-weight:400;color:rgba(163,180,202,.6)}
html[data-office-skin] .ofc-news-meta a{color:inherit;text-decoration:none}
html[data-office-skin] .ofc-news-meta a:hover{color:var(--o-e6c98c);text-decoration:underline}
html[data-office-skin] a.ofc-news-title{display:block;margin-top:3px;font-size:18px;font-weight:600;line-height:1.28;color:rgba(241,245,250,.97);text-decoration:none}
html[data-office-skin] a.ofc-news-title:hover{color:var(--o-e6c98c)}
.ofc-news-deck{margin:5px 0 0;font-size:14px;line-height:1.5;color:rgba(203,214,228,.88);
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
html[data-office-skin] a.ofc-news-credit{display:inline-block;margin-top:6px;font-size:11px;line-height:1.4;color:rgba(163,180,202,.62);text-decoration:none}
html[data-office-skin] a.ofc-news-credit:hover{text-decoration:underline}
/* The first story: its picture the card's width. */
.ofc-news.is-lead .ofc-news-top{flex-direction:column;gap:12px;padding:0 0 8px}
html[data-office-skin] .ofc-news.is-lead a.ofc-news-pic{order:0;flex:none;align-self:stretch;aspect-ratio:auto;height:clamp(180px,36cqw,300px);border-width:0 0 1px}
.ofc-news.is-lead .ofc-news-main{padding:0 16px}
.ofc-news.is-lead .ofc-news-top > .ofc-news-main:first-child{padding-top:14px}
html[data-office-skin] .ofc-news.is-lead a.ofc-news-title{font-size:23px;line-height:1.22}

.ofc-news-acts{display:flex;gap:2px;padding:0 8px 8px}
html[data-office-skin] :is(.ofc-news-acts button,.ofc-news-acts a){display:inline-flex;align-items:center;gap:7px;padding:7px 10px;cursor:pointer;
  font-size:13px;font-weight:600;line-height:1;color:rgba(163,180,202,.92);background:transparent;border:0;text-decoration:none}
html[data-office-skin] :is(.ofc-news-acts button,.ofc-news-acts a):hover{color:rgba(241,245,250,.97);background:rgba(255,255,255,.05)}
html[data-office-skin] .ofc-news-acts button.is-on{color:var(--o-d9b878)}
.ofc-news-acts button.is-on svg path{fill:color-mix(in srgb,var(--o-c6a15b) 45%,transparent)}
.ofc-news-acts a{margin-left:auto}
.ofc-news-note{padding:0 16px 10px;font-size:12.5px;color:rgba(203,214,228,.85)}
html[data-office-skin] .ofc-news-last{display:flex;align-items:center;gap:8px;width:calc(100% - 32px);margin:0 16px 12px;padding:8px 10px;cursor:pointer;
  text-align:left;font-size:13px;color:rgba(203,214,228,.9);background:rgba(255,255,255,.035);border:1px solid color-mix(in srgb,var(--o-1e3a5f) 85%,transparent)}
.ofc-news-last > span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofc-news-last > i{font-style:normal;font-size:11.5px;color:rgba(163,180,202,.7);white-space:nowrap}
.story-thread{display:flex;flex-direction:column;gap:8px;padding:12px 16px 14px;border-top:1px solid color-mix(in srgb,var(--o-1e3a5f) 85%,transparent)}
.story-note{font-size:12.5px;color:rgba(203,214,228,.85)}
.story-send{display:flex;align-items:center;justify-content:flex-end;gap:12px;margin-top:8px;font-size:12.5px;color:rgba(203,214,228,.85)}
html[data-office-skin] .story-down{align-self:flex-end;padding:2px 0;cursor:pointer;font-size:11.5px;color:rgba(163,180,202,.65);background:none;border:0}
html[data-office-skin] .story-down:hover{color:#E9B38B}
@container (max-width:520px){
  .ofc-news:not(.is-lead) .ofc-news-top{gap:12px;padding:12px 12px 6px}
  html[data-office-skin] .ofc-news:not(.is-lead) a.ofc-news-pic{flex-basis:96px;aspect-ratio:1}
  html[data-office-skin] a.ofc-news-title{font-size:16.5px}
  html[data-office-skin] .ofc-news.is-lead a.ofc-news-title{font-size:20px}
  .ofc-feed-day{font-size:12px}
}

/* ---- where it sits (lib/officeLayout.ts) ---- */
/* Three columns with both rails open: the sides give the news some room. */
html[data-office-layout="feed"] .ofc-floor.is-commons[data-w="md"] .ofc-col-left{flex-basis:276px}
html[data-office-layout="feed"] .ofc-floor.is-commons[data-w="md"] .ofc-col-chat{flex-basis:316px}
html[data-office-layout="feed"] .ofc-col-board{overflow:hidden;padding-right:0}
html[data-office-layout="feed"] .ofc-floor.is-commons[data-w="xl"] .ofc-col-left{flex-basis:360px}
html[data-office-layout="feed"] .ofc-floor.is-commons[data-w="xl"] .ofc-col-chat{flex-basis:460px}
.ofc-floor .ofc-doors.ofc-front-doors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;flex-shrink:0}
html[data-office-layout="feed"] .ofc-col-left .ofc-doors{display:none}
.ofc-floor[data-w="phone"] .ofc-front-doors .ofc-door svg{display:none}
/* Two columns: the news, and the rooms over the chat beside it. */
html[data-office-layout="feed"] .ofc-floor.is-commons:is([data-w="sm"],[data-w="xs"]){display:grid;grid-template-columns:minmax(0,1fr) 340px;
  grid-template-rows:minmax(0,44%) minmax(0,1fr);grid-template-areas:"board left" "board chat"}
html[data-office-layout="feed"] .ofc-floor.is-commons[data-w="xs"]{grid-template-columns:minmax(0,1fr) 290px}
html[data-office-layout="feed"] .ofc-floor.is-commons:is([data-w="sm"],[data-w="xs"],[data-w="phone"]) .ofc-col-board{display:block;grid-area:board}
html[data-office-layout="feed"] .ofc-floor.is-commons:is([data-w="sm"],[data-w="xs"]) .ofc-col-left{grid-area:left;max-height:none}
html[data-office-layout="feed"] .ofc-floor.is-commons:is([data-w="sm"],[data-w="xs"]) .ofc-col-chat{grid-area:chat}
/* A phone: the news first, then the rooms, then the chat, down the page. */
html[data-office-layout="feed"] .ofc-floor.is-commons[data-w="phone"] .ofc-col-board{order:-1;flex:0 0 auto;overflow:visible}
html[data-office-layout="feed"] .ofc-floor[data-w="phone"] .ofc-front{height:auto}
html[data-office-layout="feed"] .ofc-floor[data-w="phone"] .ofc-front .ofc-feed{flex:none}
html[data-office-layout="feed"] .ofc-floor[data-w="phone"] .ofc-front .ofc-feed-list{flex:none;overflow:visible;padding-right:0}

/* Opened from a door, on a floor laid out another way. */
.ofc-sheet.is-news{max-width:720px;padding:14px;box-sizing:border-box;background:linear-gradient(180deg,var(--o-132c4d),var(--o-0e2340));
  border:1px solid color-mix(in srgb,var(--o-c6a15b) 35%,transparent)}
.ofc-sheet.is-news .ofc-feed-head{padding-right:40px}
`;
