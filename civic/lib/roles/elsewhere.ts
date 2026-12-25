/** Official lists of people in public roles that this copy links to instead of copying, and why each search is done by hand. */
export const ELSEWHERE = [
  {
    title: "Alberta lobbyist registry",
    url: "https://albertalobbyistregistry.ca/apex/f?p=171:CMS:0::::CMS_SITE,CMS_PAGE:ABLBY,SRCH_REG",
    how: "Shows who is registered to lobby, for whom, and which departments. Choose Active, then All, then Search. Use the magnifying glass to search one column, such as Organization. Then do it again with Archived/Terminated. Registering is what the law requires, so it isn’t a sign of anything wrong.",
  },
  {
    title: "Federal lobbyist registry",
    url: "https://lobbycanada.gc.ca/",
    how: "Shows who lobbies Ottawa, and reports of their meetings with senior federal officials.",
  },
  {
    title: "People appointed to Alberta agencies, boards and commissions",
    url: "https://public-agency-list.alberta.ca/PublicAgencyAppointees/Index",
    how: "The province’s own list, by agency.",
  },
  {
    title: "MLAs’ public disclosure statements",
    url: "https://www.ethicscommissioner.ab.ca/disclosure/mla-public-disclosure/",
    how: "What each MLA declares they own and owe. We link and don’t copy, because the statements also cover their families.",
  },
  {
    title: "Ethics Commissioner’s investigation reports",
    url: "https://www.ethicscommissioner.ab.ca/publications/investigation-reports/",
    how: "The reports the office has published. It doesn’t comment on anything else, so finding none tells you nothing either way.",
  },
] as const;
