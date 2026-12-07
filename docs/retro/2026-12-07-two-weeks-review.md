# Measured Edition: two weeks in (review of 7 December 2026)

Fourteen editions published (24 Nov – 7 Dec), all on time since the Cloudflare timer took over
on 28 Nov (live 03:49–03:56 IST; 4 Dec at 03:13). This review reads the last week of editions
(1–7 Dec: 482 stories), the live site, the code and the earlier revisions.

## What's working

- **Punctuality and cost.** Every edition since 28 Nov came out before 4 am with no help, at
  $1.51–1.75 a day ($21.52 for all fourteen editions; test runs not counted).
- **The writing.** Stories are attributed, concrete and balanced; contested stories carry a
  "how each side sees it" box (13–20 a day). No invented figures have turned up since the
  1 Dec corrections, and the checks that send copy back are doing their job.
- **Pictures.** 462 of 482 stories had one (96%).
- **The daily under-reported piece** has run every day since 2 Dec (it was missing on 30 Nov
  and 1 Dec).
- **Charts from source figures**: 2–5 a day since they started on 2 Dec.

## What was broken or weak

1. **Markets were wrong for a week.** Nifty showed 30 Nov's close from 1 to 7 Dec (NSE's archive
   stopped answering us), and Sensex, S&P 500 and Nasdaq disappeared from 5 Dec (Google Finance
   stopped putting a month of closes in its pages). *Fixed today*: Google's one-month view for all
   four indices, a stored history so one bad day can't empty a tile, stale quotes are now left off
   instead of shown, and GIFT Nifty added.
2. **Sources are shrinking from GitHub's servers.** Feeds failing each morning rose from 16 to
   32 of 180. The Indian Express and UNI refuse GitHub's servers only; Business Standard,
   News18 and now the Guardian's RSS refuse our reader everywhere. We don't get round refusals,
   so the fix is more outlets.
3. **One paper still leads too much.** The Hindu is credited first on 11–16 stories a day (the
   /standards/ promise is about one in seven, ~11). The cap can only swap when another outlet
   can lead; on 6+ stories a day The Hindu is the only lead-eligible source.
4. **Too many single-source stories**: 103 of 482 (21%), up to 26 on 7 Dec.
5. **Right-of-centre voices are thin**: 109 of 1,400 credits (8%) were centre-right or right,
   599 (43%) left or centre-left. Most Indian right-of-centre outlets we carry are
   corroborate-only by our own rules, and the ones we could add refuse feed readers.
6. **The front page's hierarchy.** The lead was the slate editor's pick from headlines alone: on
   7 Dec a temple speech led while a change of government in Israel sat third. The
   under-reported piece got a page-wide photograph, bigger than the lead's. There was nothing for
   a reader who skims: below the four leads came 65 stories in section order.
7. **The under-reported label slipped.** 7 Dec's piece was a Supreme Court ruling on the Dharavi
   tender, which every national paper ran. The code's check compares headline words, and the
   papers that would have shown the match (IE, BS) can't be read from our servers.
8. **Non-English reporting was invisible.** The pipeline dropped every headline not in Latin
   script, so the largest papers in India (Dainik Bhaskar, Dainik Jagran, Malayala Manorama,
   Eenadu, Lokmat, Anandabazar…) could never have been read.

## What changed today

- Markets: as above, plus GIFT Nifty (Kotak Securities' public page, 5paisa as fallback).
- **Front page decided with the stories written.** After writing, Opus looks at the finished
  edition, picks the four leads and writes **In brief**: one plain line each for the 6–8 other
  stories a skimmer shouldn't miss, checked in code for stock phrases and figures the story
  doesn't give. Tried on 7 Dec's edition: it led with the Israeli government and the Odisha hooch
  deaths, for $0.075.
- **Hierarchy**: lead → In brief → under-reported piece (picture beside the text, no longer page
  wide) → sections.
- **Under-reported triage** now rejects anything a national paper would certainly have run.
- **Outlets in other languages** (see below): headlines are translated into English (Sonnet,
  batch, titles only, about $0.10–0.15 a day) before grouping, the editor's menu and the
  coverage search; the writer reads the original article; story pages mark the source's
  language; /sources/ explains it.

## New sources

A check from a home connection on 7 Dec tried 103 outlets in 25 languages (feed, robots.txt,
an article page, picture, text in the page, paywall). 51 feeds from 46 outlets went in, all
read through our own gatherer and checked (2,768 items in the last 26 hours; about 620 reach
the editor after the per-owner caps). A live translation of one headline from each feed cost
$0.03 and read correctly (e.g. Eenadu and Dainik Bhaskar both had the Telangana Nipah cases).

- **Indian languages (32 feeds, 27 outlets, 10 languages)**, most routed to the seven cities:
  - Delhi: Amar Ujala, Dainik Jagran, Hindustan (Hindi).
  - Mumbai: Loksatta, Sakal (Marathi).
  - Kolkata: Bartaman, Sangbad Pratidin (Bengali).
  - Chennai: Daily Thanthi, Dinamani (Tamil).
  - Hyderabad: Eenadu, Andhra Jyothy (Telugu).
  - Bengaluru: Prajavani, Kannada Prabha, Udayavani, Vijayavani (Kannada).
  - Kochi: Malayala Manorama, Mathrubhumi, Janmabhumi (Malayalam).
  - National: Dainik Bhaskar, Amar Ujala, Dainik Jagran, Hindustan, Prabhat Khabar, Daily Thanthi,
    Eenadu, Sakshi, Gujarat Samachar, Sambad (Odia), Asomiya Pratidin (Assamese), and BBC Hindi,
    Tamil and Telugu.
- **The world in its own languages (19 outlets, 11 languages)**: Tagesschau, Der Spiegel, FAZ; RFI, Le Figaro;
  El País, El Mundo, La Nación; Lianhe Zaobao; NHK; Yonhap; Asharq Al-Awsat; Meduza, Kommersant;
  ANSA; Daily Jang, BBC Urdu; Prothom Alo, BBC Bangla.
- **Tiers.** Papers owned by politicians or close to a party confirm but never lead (Dainik
  Jagran, Andhra Jyothy, Vijayavani, Sambad, Le Figaro for Dassault, Asharq Al-Awsat,
  Kommersant). Party papers are perspective only (Sangbad Pratidin, Sakshi, Janmabhumi). Times
  group language papers (Navbharat Times, Maharashtra Times, Ei Samay, Vijay Karnataka) and Hindu
  Tamil Thisai were left out on purpose: those groups are already over-represented.
- **Left out because they refuse us or can't be read**: Anandabazar Patrika, Deshabhimani,
  Patrika, Globo, la Repubblica, Hürriyet, Ukrainska Pravda (403); Die Zeit (robots.txt bars
  everyone); Le Monde, Libération, Público (article pages refuse); Folha (links pass through a
  host robots.txt bars); Dinamalar, Xinhua, People's Daily (feeds stale or frozen). Nothing is
  worked around.
- **Pipeline fixes that came with it**: pages are now decoded in their own character set (Folha's
  and El Mundo's Latin-1 text would have come out garbled), and figures written in Indian
  digits are compared as numbers in the copy checks.

## What to watch in the 8 Dec edition

- The log lines `translate: N/M headlines in English` and `front page: …`; stats now carry
  `translated` and `languageCredits` (how many story credits went to outlets in other languages).
- Whether The Hindu's first credits and the single-source count fall.
- Cost: expect about $1.90–2.05 (translation ~$0.15–0.20, front page ~$0.08, a longer editor
  menu, a little more writer input for non-English pages, which take more tokens).
- Whether the new feeds answer GitHub's servers as they answered a home connection (the Indian
  Express and UNI don't): the log's failed-feeds list.
- Markets: Sensex, Nifty, GIFT Nifty, S&P, Nasdaq all dated 7 Dec (US) / 7 Dec (India).

## Still open (owner's call)

- A contact address for corrections and takedowns (Email Routing), Search Console, the IT Rules
  question (parked until there are real readers).
- Whether to honour AI-specific robots.txt groups now that robots.txt is back on (since 3 Dec).
- The Anthropic credit balance: at ~$2 a day, $100 of credits lasts about seven weeks from
  launch; worth checking the console balance.
