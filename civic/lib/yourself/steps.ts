import type { Citation } from "../money/rules.ts";

/**
 * How an Albertan can see what is online about themselves and get it taken down. Links and letters
 * only: the page asks for nothing, keeps nothing and looks nobody up.
 *
 * What may be on this list: something that works on you. It either proves you are you (a code to
 * your own inbox, your own sign-in), acts on your own device, or takes a listing down. A search
 * that answers about anybody (a username, a face, an email, a phone number) is left out even when
 * people use it on themselves, because it works just as well on someone hiding from an abuser.
 * Four exceptions say so on the page: a leak checker's first box, a search for copies of one picture,
 * a face-search site's own removal form, and Google's alerts, which don't seem to check who is asking.
 */
export const CHECKED_ON = "2026-12-25";

export interface Step {
  title: string;
  url: string;
  /** What to do and what it gets you. */
  does: string;
  /** The catch. */
  careful?: string;
  /** "page" when we opened the page; "search" when we only saw it in search results. */
  seen: Citation["seen"];
}
export interface Part {
  id: string;
  title: string;
  intro?: string;
  steps: Step[];
}

/** Read before anything else on the page: tidying up can tip someone off, or destroy proof. */
export const SAFETY = {
  title: "Is someone following, watching or threatening you?",
  lines: [
    "Talk to someone before you change anything here. Closing an account or taking a page down can warn the person, and can destroy proof the police need.",
    "Save dated copies first. Use a phone or computer they have never had, because opening this page shows in the browser's history. Don't type a new or secret address into any form or letter.",
  ],
  contacts: [
    { when: "In danger now", name: "911", tel: "911", note: "" },
    { when: "Family violence help, day or night", name: "211", tel: "211", note: "call, text or chat" },
    { when: "A shelter near you", name: "1-866-331-3933", tel: "1-866-331-3933", note: "press 1. If it doesn't connect, call 211" },
  ],
  sources: [
    { title: "Family violence: find supports (Government of Alberta)", url: "https://www.alberta.ca/family-violence-find-supports", seen: "page", on: CHECKED_ON },
    { title: "Get help and support (Government of Alberta)", url: "https://www.alberta.ca/get-help-and-support", seen: "page", on: CHECKED_ON },
    { title: "Technology safety plan (Tech Safety Canada)", url: "https://techsafety.ca/resources/toolkits/technology-safety-plan-tip-sheet/", seen: "search", on: CHECKED_ON },
  ] satisfies Citation[],
};

/** Time-boxed: the province's page changes, and this box goes once it closes. */
export const THEFT = {
  title: "The December 2026 theft of Alberta government data",
  url: "https://www.alberta.ca/cybersecurity-incident",
  does: "The province says up to about 350,000 people could be affected, and that names, birth dates, addresses, health care numbers and social insurance numbers may be in it. Some of it was put online. You can't look yourself up. The province will contact the people it confirms were affected, and offer them credit monitoring through Equifax.",
  /** The words the page turns into a link to the fraud alert below. */
  act: { before: "If you think someone is using your information, tell your bank and ask both credit bureaus for a ", link: "fraud alert", to: "#identity", after: ". If it's your social insurance number, call Service Canada at 1-800-206-7218." },
  careful: "It won't call, text or email to ask for your social insurance number, banking details or passwords. Anyone who does is a scammer. Don't trust a site that offers to check this theft for you, and don't go looking for the files.",
  sources: [
    { title: "Cybersecurity incident (Government of Alberta), updated December 22, 2026", url: "https://www.alberta.ca/cybersecurity-incident", quote: "If we confirm you are affected by the incident, the Government of Alberta will contact you directly.", seen: "page", on: CHECKED_ON },
    { title: "Identity theft (Government of Alberta)", url: "https://www.alberta.ca/identity-theft", seen: "page", on: CHECKED_ON },
  ] satisfies Citation[],
};

/** Where to begin. Each is a step from the parts below, or a letter. */
export const FIRST: { text: string; to: string }[] = [
  { text: "Search for yourself", to: "#find" },
  { text: "See which leaks your email was in", to: "https://haveibeenpwned.com/NotifyMe" },
  { text: "Take your home listing off Canada411", to: "https://www.canada411.ca/help.html" },
  { text: "Get your free credit reports", to: "https://www.canada.ca/en/financial-consumer-agency/services/credit-reports-score/order-credit-report.html" },
  { text: "Send letter 2 to one company you wonder about", to: "#letters" },
];

/** Needs no website: the first thing anyone looking for you would do. */
export const SEARCH_YOURSELF = [
  "Open a private window, so your own history doesn't change the answers.",
  "Search your name in quotation marks, then again with your town, your employer or your school.",
  "Do the same with old names, your phone number, your address, your email and every username you remember.",
  "Look at the pictures and videos too, and go a few pages in.",
  "Write down the address of each page that bothers you. You'll need it to ask for removal.",
];

export const PARTS: Part[] = [
  {
    id: "find",
    title: "See what's out there",
    steps: [
      { title: "Leaked accounts: Have I Been Pwned, Notify Me", url: "https://haveibeenpwned.com/NotifyMe", does: "Type your own email, click the link it sends you, and see which known leaks you were in. It then writes to you about new ones.", careful: "It only knows the leaks it was given. The box on its front page answers for any address, so anyone can check yours. You can opt out of that, below.", seen: "search" },
      { title: "Google: Results about you", url: "https://support.google.com/websearch/answer/12719076?hl=en", does: "Give Google your name, address, phone and email. It tells you when they show up in a search and lets you ask for removal.", careful: "You need a Google account and to be over 18. News reports say it reached Canada in 2024, but we found no page where Google says so. We found nothing saying Google checks that the details are yours. You're also handing Google what you want hidden.", seen: "search" },
      { title: "Old accounts: your own inbox", url: "https://support.google.com/mail/answer/7190?hl=en", does: "Search your mail for \"welcome\", \"verify\" and \"your account\". Those are the messages sites send when you join. In Gmail, add older_than:2y to reach back.", careful: "It misses accounts opened with an address you've lost.", seen: "search" },
      { title: "Old accounts: passwords saved by Google", url: "https://support.google.com/accounts/answer/9457609?hl=en", does: "The list at passwords.google.com shows the sites you saved a password for, and which passwords have leaked.", seen: "search" },
      { title: "Old accounts: passwords saved by an iPhone", url: "https://support.apple.com/guide/iphone/change-weak-or-compromised-passwords-iphd5d8daf4f/ios", does: "Open the Passwords app for the list. Tap Security for the ones that leaked.", seen: "search" },
      { title: "Sites you joined with Google", url: "https://support.google.com/accounts/answer/13533235?hl=en", does: "Lists each app and site you signed in to that way.", careful: "Cutting the link doesn't delete what the site holds. Close the account on that site first. The same goes for the next two.", seen: "search" },
      { title: "Sites you joined with Apple", url: "https://support.apple.com/en-us/102571", does: "The same list for your Apple account.", seen: "search" },
      { title: "Sites you joined with Facebook", url: "https://www.facebook.com/help/218345114850283", does: "The same list for your Facebook account.", seen: "search" },
      { title: "Copies of a picture you posted: TinEye", url: "https://tineye.com/", does: "Give it one of your own pictures and it finds pages using that same picture. It doesn't search by face.", careful: "It keeps what you upload for up to 24 hours, and doesn't check the picture is yours.", seen: "search" },
    ],
  },
  {
    id: "remove",
    title: "Take it down",
    intro: "Start with the website that shows it, using the letter below. Search engines only hide a page. They don't delete it.",
    steps: [
      { title: "Canada411", url: "https://www.canada411.ca/help.html", does: "A form on this help page takes your listing off the website, in about two working days.", careful: "It asks for an email and a reason: use an email only you can read, and give no details. The printed book and the operator still have your number. For those, ask your phone company for an unlisted number, and what it costs. On a shared account the change may show on the bill.", seen: "search" },
      { title: "411.ca, a different company", url: "https://411.ca/contact", does: "Send letter 1 to its privacy officer, privacy@411.ca.", careful: "We found no removal form and no promise of how long it takes.", seen: "search" },
      { title: "Google: remove private details from search", url: "https://support.google.com/websearch/answer/9673730?hl=en", does: "Asks Google to drop pages showing your address, phone, email, ID or bank numbers, or that publish your details to threaten you. You don't need an account.", careful: "It usually says no to news, school and government pages.", seen: "search" },
      { title: "Google: refresh a page that changed", url: "https://support.google.com/webmasters/answer/7041154?hl=en", does: "Once a page is gone or changed, this asks Google to stop showing the old words.", seen: "search" },
      { title: "Bing: report a page with private details", url: "https://support.microsoft.com/en-us/bing/how-to-report-a-concern-or-contact-bing", does: "The same kind of request to Microsoft.", careful: "Microsoft says it removes results only in a narrow set of cases.", seen: "search" },
      { title: "Have I Been Pwned: opt out", url: "https://haveibeenpwned.com/OptOut", does: "Stops other people seeing your address in its open search. Pick the first choice, which hides it.", careful: "Full deletion can backfire: the next leak may make your address searchable again.", seen: "search" },
      { title: "PimEyes, a face-search site: opt out", url: "https://pimeyes.com/en/opt-out", does: "Asks it to stop showing pictures that match your face. One request for each photo.", careful: "You must send it a face photo and an ID. Cover everything on the ID except your name and face. The pictures stay on the websites they came from, and new ones may turn up later.", seen: "search" },
      { title: "Sexual pictures of you, real or fake: Google", url: "https://support.google.com/websearch/answer/16854698?hl=en", does: "Asks Google to take them out of its results, and can watch for copies.", careful: "If you were under 18 in the picture, don't use this form. Go to Cybertip.ca or the police.", seen: "search" },
      { title: "Sexual pictures of you: StopNCII", url: "https://stopncii.org/", does: "For adults. It makes a code from the picture on your own device, and sites that have joined use the code to block copies. The picture itself isn't sent.", seen: "search" },
      { title: "Sexual pictures from before you were 18: Take It Down", url: "https://takeitdown.ncmec.org/", does: "Works the same way, for pictures taken when you were under 18.", seen: "search" },
    ],
  },
  {
    id: "companies",
    title: "Make companies tell you, stop and delete",
    intro: "In Alberta you can make a company show you what it holds about you, who it gave it to and what it's used for. You can also take back your consent. Use letters 2 and 3 below.",
    steps: [
      { title: "Alberta companies: Personal Information Protection Act", url: "https://www.alberta.ca/accessing-your-personal-information", does: "Covers most shops, landlords, employers, credit unions and ATB. They have 45 days to answer, and can add 30 more.", careful: "They may charge a reasonable fee, but must give you an estimate first, and can hold some things back. It doesn't cover political parties, journalism, private individuals, or a society's work apart from what it sells.", seen: "page" },
      { title: "Banks, phone companies, airlines and companies outside Alberta: the federal law", url: "https://www.priv.gc.ca/en/privacy-topics/accessing-personal-information/api_bus/", does: "They have 30 days, and can add more if they tell you why. No answer in time counts as a refusal.", careful: "This law covers banks and phone companies even inside Alberta.", seen: "search" },
      { title: "Refused or ignored? Alberta's privacy commissioner", url: "https://oipc.ab.ca/request-a-review-file-a-complaint/", does: "Free, and it can order an Alberta company to act. If a company refuses to show you your information, ask for a review within 30 days of being told. If it never answers in its 45 days (or the longer time it gave you), you can ask for a review then, and the 30-day limit doesn't apply. If it misused your information, write to it first and give it 30 business days, about six weeks.", careful: "Keep proof of what you sent and when. The company gets a copy of your form.", seen: "search" },
      { title: "Refused or ignored under the federal law? The Privacy Commissioner of Canada", url: "https://www.priv.gc.ca/en/report-a-concern/file-a-formal-privacy-complaint/file-a-complaint-about-a-business/", does: "Free. Write to the company first, and complain within six months.", careful: "It can recommend, not order, and can take months. After that it's Federal Court.", seen: "search" },
      { title: "Acxiom, a data seller with a policy for Canadians", url: "https://www.acxiom.com/privacy/canadian-data-products-privacy-policy/", does: "Ask what it holds on you, or opt out, online or at 1-877-774-2094.", careful: "It asks for your name, address, birth date and phone to find you.", seen: "search" },
      { title: "Epsilon, a marketing data company", url: "https://legal.epsilon.com/dsr", does: "Its policy says Canadians can see, correct and delete what it has, or opt out. Also at 1-866-267-3861.", careful: "It asks test questions to check it's you, and covers its own lists only.", seen: "search" },
      { title: "ZoomInfo, which sells work contact details", url: "https://privacy.zoominfo.com/privacy-center", does: "If you have a work email or a public job title, you can see its profile of you and have it changed or removed.", careful: "It keeps a little about you so it doesn't add you back.", seen: "search" },
      { title: "Clearview AI, the US face-search company", url: "https://oipc.ab.ca/alberta-court-of-appeal-upholds-information-and-privacy-commissioners-order-regarding-clearview-ai/", does: "Alberta's privacy commissioner ordered it to stop collecting Albertans' faces and delete the ones it has. Alberta's top court upheld that on December 4, 2026. Letter 4 asks what it has done.", careful: "It may still ask the Supreme Court of Canada to hear it. We found no form for Canadians and no proof that anything has been deleted.", seen: "search" },
    ],
  },
  {
    id: "marketing",
    title: "Turn down the tracking and the junk",
    steps: [
      { title: "Android: delete the advertising ID", url: "https://support.google.com/My-Ad-Center-Help/answer/12155656?hl=en&co=GENIE.Platform%3DAndroid", does: "This is the number apps use to follow you from one to another. In Settings, look for Privacy, then Ads.", seen: "search" },
      { title: "iPhone: stop apps asking to track you", url: "https://support.apple.com/en-us/102420", does: "In Settings, Privacy & Security, Tracking, turn off \"Allow Apps to Request to Track\".", seen: "search" },
      { title: "AdChoices Canada", url: "https://youradchoices.ca/en/tools", does: "Tells its member ad companies not to use your browsing to pick ads.", careful: "Repeat it on every browser and device. Clearing your cookies undoes it.", seen: "search" },
      { title: "Canada Post's address list and flyers", url: "https://www.canadapost-postescanada.ca/cpc/en/personal/consumers-choice.page", does: "Two separate steps: a note on your mailbox for flyers, and a form or a call to 1-800-267-1177 to come off the list it uses for marketing.", careful: "Do it again if you move.", seen: "search" },
      { title: "Do Not Mail list", url: "https://thecma.ca/resources/consumer-centre/get-less-print-mail", does: "Tells members of the Canadian Marketing Association to stop mail with your name on it.", careful: "Your name and address go to its members and other businesses, so they can remove you.", seen: "search" },
      { title: "Emails and texts from companies", url: "https://laws-lois.justice.gc.ca/eng/acts/e-1.6/FullText.html", does: "Unsubscribe. By law it's free, and they must stop within 10 business days.", careful: "Only for companies you know. A link in a scam message can make things worse. Charities raising money and political parties are mostly exempt.", seen: "search" },
      { title: "National Do Not Call List", url: "https://www.lnnte-dncl.gc.ca/en/Consumer/Register-your-number", does: "Free. Telemarketers have 31 days to stop.", careful: "Charities, parties, pollsters and companies you dealt with lately may still call. Ask each one to take you off its own list. Scammers ignore it.", seen: "search" },
    ],
  },
  {
    id: "government",
    title: "See what governments hold about you",
    steps: [
      { title: "An Alberta ministry, city, school board, police service or university", url: "https://www.alberta.ca/access-to-information-requests", does: "Ask for your own records. No application fee. They have 30 business days, about six weeks, and can take longer in some cases.", careful: "You can have a mistake fixed, but not have the record deleted. Some of the province's websites were down after the theft.", seen: "page" },
      { title: "A federal department", url: "https://www.canada.ca/en/treasury-board-secretariat/services/access-information-privacy/access-information/request-information/make-request.html", does: "Free. Send one request to each department and choose \"personal information\".", seen: "page" },
      { title: "Your health records", url: "https://www.alberta.ca/access-your-health-information", does: "See some online with a MyHealth Alberta account. For the rest, write to the clinic, pharmacy or Alberta Health Services.", careful: "For copies they can ask for $25 before they start, plus copying costs. You can ask them to waive it if you can't afford it.", seen: "page" },
      { title: "Alberta's voters list", url: "https://www.elections.ab.ca/voters/register-to-vote/", does: "Parties, candidates and MLAs can get a copy. Call Elections Alberta at 780-427-7191 and ask to be left off it.", careful: "You'll need ID, will have to sign a declaration to vote, and won't get a Where to Vote card. Copies already out can't be recalled. Towns and cities keep their own list, so ask yours too.", seen: "page" },
      { title: "The federal voters list", url: "https://www.elections.ca/content.aspx?section=vot&dir=reg%2Fdes&document=index&lang=e", does: "A signed letter or form takes you off, or stops it being shared with provinces and towns. You can still vote.", seen: "search" },
    ],
  },
  {
    id: "identity",
    title: "Stop someone using your name",
    steps: [
      { title: "Your free credit reports", url: "https://www.canada.ca/en/financial-consumer-agency/services/credit-reports-score/order-credit-report.html", does: "Ask both Equifax and TransUnion, online or by mail. Look for loans, addresses and checks you don't know.", careful: "Take the free report, not the paid monitoring beside it. They have to ask for your ID.", seen: "page" },
      { title: "Who has seen your credit file", url: "https://open.alberta.ca/publications/your-credit-report", does: "In Alberta a credit bureau must tell you where its information came from, unless that is obvious, and who got a report on you in the last six months.", careful: "Ask in writing. The link is the province's tip sheet from October 2022.", seen: "page" },
      { title: "A fraud alert", url: "https://www.canada.ca/en/financial-consumer-agency/services/credit-reports-score/check-errors.html", does: "Asks lenders to check it's really you. Ask both bureaus: Equifax at 1-800-465-7166 and TransUnion at 1-800-663-9980. At Equifax ask for an \"Identity Alert\", the kind anyone can have.", careful: "It warns lenders and doesn't stop them. Alberta has passed a law for a full credit freeze, but we found no start date.", seen: "page" },
      { title: "Alberta's Identity Theft Statement", url: "https://www.alberta.ca/identity-theft", does: "A ready-made form to tell banks and companies someone used your identity, with the steps to take.", seen: "page" },
      { title: "Tell the Canadian Anti-Fraud Centre", url: "https://antifraudcentre-centreantifraude.ca/report-signalez-eng.htm", does: "Report it online or at 1-888-495-8501, and tell your police and your bank.", seen: "search" },
      { title: "Your passport is lost, stolen or used by someone else", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/protect-fraud.html", does: "Call the passport program at 1-800-567-6868 right away. A passport reported lost or stolen is cancelled, and border officers in other countries are told.", seen: "page" },
    ],
  },
];

/** Closing accounts. Every one of these needs the person's own sign-in. */
export const CLOSE_ORDER = "Save your copy first. Then move anything that signs in with that account, close those accounts, and close Google, Apple, Microsoft or Facebook last.";
export interface Platform {
  name: string;
  copy: string;
  close: string;
  know: string;
}
export const PLATFORMS: Platform[] = [
  { name: "Google", copy: "https://support.google.com/accounts/answer/3024190?hl=en", close: "https://support.google.com/accounts/answer/32046?hl=en", know: "Ends Gmail and Drive too. You can delete only Gmail and keep the rest." },
  { name: "Facebook", copy: "https://www.facebook.com/help/212802592074644", close: "https://www.facebook.com/help/224562897555674", know: "Usually 30 days to change your mind, and up to 90 to delete everything. Logging in can cancel it." },
  { name: "Instagram", copy: "https://help.instagram.com/181231772500920", close: "https://help.instagram.com/139886812848894", know: "30 days to change your mind, and up to 90 to finish." },
  { name: "Apple", copy: "https://support.apple.com/en-us/102283", close: "https://support.apple.com/en-us/102283", know: "Permanent. You lose the apps, music and films you bought." },
  { name: "Microsoft", copy: "https://support.microsoft.com/en-us/accounts-billing/security/view-your-data-on-the-privacy-dashboard", close: "https://support.microsoft.com/en-us/accounts-billing/manage/how-to-close-your-microsoft-account", know: "You lose Outlook mail, and saved BitLocker keys that may be needed to open your own computer." },
  { name: "Amazon", copy: "https://www.amazon.ca/gp/help/customer/display.html?nodeId=TP1zlemejtTn6pwYKS", close: "https://www.amazon.ca/gp/help/customer/display.html?nodeId=GDK92DNLSGWTV6MP", know: "Closes your account on Amazon's other country sites too. You have 5 days to confirm by email or text." },
  { name: "LinkedIn", copy: "https://www.linkedin.com/help/linkedin/answer/a1339364/downloading-your-account-data", close: "https://www.linkedin.com/help/linkedin/answer/a1379064", know: "To stay but hide from search engines, turn off your profile's public visibility." },
  { name: "X", copy: "https://help.x.com/en/managing-your-account/how-to-download-your-x-archive", close: "https://help.x.com/en/managing-your-account/how-to-deactivate-x-account", know: "Gone after 30 days if you don't log in. X says this doesn't remove your data from its systems." },
  { name: "TikTok", copy: "https://support.tiktok.com/en/account-and-privacy/personalized-ads-and-data/requesting-your-data", close: "https://support.tiktok.com/en/account-and-privacy/deleting-an-account/deleting-an-account", know: "Choose delete, not deactivate, which keeps everything." },
  { name: "Reddit", copy: "https://support.reddithelp.com/hc/en-us/articles/360043048352-How-do-I-request-a-copy-of-my-Reddit-data-and-information", close: "https://support.reddithelp.com/hc/en-us/articles/360043047932-If-I-delete-my-account-what-happens-to-my-username-posts-and-comments", know: "Your posts stay up without your name. Delete the ones that give you away first." },
];
export const OTHER_SITES: Step = { title: "Any other site: JustDeleteMe", url: "https://justdeleteme.xyz/", does: "A volunteer list of links to each site's own delete page.", careful: "Check the address bar shows the real site before you sign in.", seen: "search" };

/** What nobody can promise, so that no one pays for it or counts on it. */
export const LIMITS = [
  "Canada has no general right to be deleted. A company can keep what it needs for legal or business reasons. A federal bill would add more, but it isn't law.",
  "Copies made before you asked are out of your reach, and a foreign company may ignore you.",
  "Google doesn't have to hide results for your name. The federal privacy commissioner says it should in some cases, Google refused, and the question is before the Federal Court.",
  "Paid removal services do some of this for you. In a small US test by Consumer Reports, published in 2024, seven of them together removed about a third of the listings. Doing it by hand removed more. We found no test on Canadian sites.",
];
export const LIMIT_SOURCES: Citation[] = [
  { title: "Bill C-36, 45th Parliament (still a bill)", url: "https://www.parl.ca/legisinfo/en/bill/45-1/c-36", seen: "search", on: CHECKED_ON },
  { title: "Privacy Commissioner of Canada on Google search results, August 2026", url: "https://www.priv.gc.ca/en/opc-news/news-and-announcements/2026/nr-c_260828/", seen: "search", on: CHECKED_ON },
  { title: "Consumer Reports, test of removal services, 2024", url: "https://innovation.consumerreports.org/wp-content/uploads/2024/08/Data-Defense_-Evaluating-People-Search-Site-Removal-Services-.pdf", seen: "search", on: CHECKED_ON },
  { title: "Personal Information Protection Act (Alberta), read in the A2AJ law database, since the government's own copy was down. This link is its catalogue page", url: "https://open.alberta.ca/publications/p06p5", seen: "page", on: CHECKED_ON },
];

export interface Letter {
  id: string;
  title: string;
  before: string;
  text: string;
}
/**
 * Letters to start from. They ask, and claim only what the two acts say. The acts' words were read
 * in the A2AJ law database, not on the governments' own sites (Alberta's was down on 2026-12-25), and no lawyer has checked them.
 */
export const LETTERS: Letter[] = [
  {
    id: "website",
    title: "Letter 1: please take my details off your page",
    before: "Save a dated copy of the page first. If it threatens you, talk to the police before you write.",
    text: `Subject: Please remove my personal details from your page

Hello,

This page on your website shows my personal details:
[page address]

It shows my [home address / phone number / email / photo]. I do not agree to this being there.

Please take these details off the page and tell me when it is done. If you will not, please tell me why, and where you got them.

I am asking only about information about me.

Thank you,
[your name]
[date]`,
  },
  {
    id: "access",
    title: "Letter 2: tell me what you hold about me",
    before: "Send this before letter 3, because deleting can remove the proof you need. Keep a copy and proof of the day it arrived: the deadline counts from then. Never put your social insurance number or a copy of your ID in a first letter. It doesn't fit a credit bureau, a doctor or a pharmacy, which have their own ways, above.",
    text: `Subject: Request for my own personal information

[date]
To: Privacy Officer, [company name]

I am asking for my own personal information. I make this request under [keep one: Alberta's Personal Information Protection Act, sections 24 and 26 / the federal Personal Information Protection and Electronic Documents Act, section 8 and Schedule 1, clause 4.9]. If the other of these two laws applies to you, please treat this as a request under that law.

Please:
1. Tell me whether you hold personal information about me, and send me a copy.
2. Tell me what you have used it for, and what you use it for now.
3. Name the people and organizations you have given it to. If you cannot list them, tell me who you may have given it to.
4. Tell me where you got it.

To help you find my records:
Name I used with you: [name]
Account number, if any: [number]
Email, phone or address you already have for me: [only what they already have]

If you need to confirm who I am, tell me the least you need and a safe way to send it. Please use it only for this request.

Please answer within [45 days for the Alberta law / 30 days for the federal law] of getting this letter. If there is a fee, send me a written estimate first. If you refuse any part, tell me why, which section you rely on, and how I can complain.

Please keep my information until this request, and any complaint about it, is finished.

[your name]
[how to reach you]`,
  },
  {
    id: "stop",
    title: "Letter 3: stop using it, and delete what you don't need",
    before: "Wait for the answer to letter 2. If you still use the company, start with marketing and selling, because withdrawing everything can end its service. This doesn't cancel a debt or a contract, clear a credit bureau's file, or stop your employer using what it needs. The dates are requests, not legal deadlines.",
    text: `Subject: I withdraw my consent

[date]
To: Privacy Officer, [company name]

I withdraw my consent for you to collect, use or share my personal information for [keep what applies: marketing / selling it or sharing it with other companies / everything]. This takes effect on [a date about two weeks from now]. I do this under [keep one: Alberta's Personal Information Protection Act, section 9 / the federal Personal Information Protection and Electronic Documents Act, Schedule 1, clause 4.3.8]. If the other of these two laws applies to you, please treat this as notice under that law.

Please:
1. Stop, and tell any company that handles my information for you to stop.
2. Tell me what will change for me because of this.
3. Destroy my information, or make it so it cannot identify me, wherever you no longer need it.
4. If you keep anything, tell me what it is, why, and when you will destroy it.
5. Tell those you gave it to that I have withdrawn my consent.

Name I used with you: [name]
Account number, if any: [number]
Email or phone you already have for me: [only what they already have]

[Keep one: Please also close my account. / I am keeping my account. Please keep only what you need to run it.]

Please confirm in writing what you have done by [a date about 30 days from now].

[your name]
[how to reach you]`,
  },
  {
    id: "clearview",
    title: "Letter 4: to Clearview AI, from an Albertan",
    before: "Read the order first: it is linked in the sources under these letters. Use the postal address on Clearview's contact page, not its web form, which asks for a photo of your face. This letter sends no photo or ID, on purpose. It may refuse to act without one. Keep proof of the date you sent it. After 30 business days you can take it to Alberta's privacy commissioner.",
    text: `Subject: Order P2021-12 and my information

[date]

I live in Alberta. Order P2021-12 of Alberta's Information and Privacy Commissioner requires you to stop collecting images and biometric facial arrays of individuals in Alberta, and to delete those you hold. The Alberta Court of Appeal dismissed your appeal on December 4, 2026 (2026 ABCA 400).

Please tell me in writing:
1. What steps you have taken to comply, and what you reported to the Commissioner.
2. How an Albertan can have their images deleted without giving you a new photo.
3. If you say a photo is needed: what it is used for, who sees it, when it is deleted, and what you keep afterward.

I do not consent to any photo or ID I send being added to your database.

[your name]
[how to reach you]`,
  },
];

export const LETTER_SOURCES: Citation[] = [
  { title: "Personal Information Protection Act (Alberta), sections 9, 24 to 32 and 35, read in the A2AJ law database, since the government's own copy was down. This link is its catalogue page", url: "https://open.alberta.ca/publications/p06p5", seen: "page", on: CHECKED_ON },
  { title: "Personal Information Protection and Electronic Documents Act (Canada), section 8 and Schedule 1", url: "https://laws-lois.justice.gc.ca/eng/acts/P-8.6/", seen: "search", on: CHECKED_ON },
  { title: "Order P2021-12, Alberta's Information and Privacy Commissioner", url: "https://oipc.ab.ca/decision/p2021-12-2/", seen: "search", on: CHECKED_ON },
  { title: "Alberta Court of Appeal, 2026 ABCA 400, as the Commissioner announced it", url: "https://oipc.ab.ca/alberta-court-of-appeal-upholds-information-and-privacy-commissioners-order-regarding-clearview-ai/", seen: "search", on: CHECKED_ON },
];

/** How many of the linked pages we opened, said on the page so nobody takes the rest as checked. */
export function pagesOpened() {
  const steps = [...PARTS.flatMap((p) => p.steps), OTHER_SITES];
  return { opened: steps.filter((s) => s.seen === "page").length, all: steps.length + PLATFORMS.length * 2 };
}
