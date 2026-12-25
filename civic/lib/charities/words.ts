/** Said above every figure a charity reported. */
export const SAID_SO = "These figures are what each charity wrote on its yearly return to the Canada Revenue Agency. The agency publishes them as they were reported, and some have typing errors.";

/** Why a charity's own figure for provincial money and the province's grant files rarely agree. */
export const WHY_THEY_DIFFER = "The two rarely match, and that alone means nothing. A charity’s year may end in any month. Its figure can include money from health bodies, school boards and agencies, which the grant files leave out, and payment for services, which isn’t a grant.";

/** What a same-named line on a register does and doesn't show. */
export const BY_NAME_ONLY = "Matched by name, because the lists share no number. Small differences such as “The” or “Ltd.” are passed over. An older body can have the same name as a newer one.";

/** Beside a yearly return that is about a thousand times smaller than the same charity's others. */
export const IN_THOUSANDS = "It looks as if this return was written in thousands of dollars. The figures are shown as they were filed.";
/** Beside a figure far above the same charity's other years, that nothing else in the return bears out. */
export const TOO_HIGH = { revenue: "What it took in looks mistyped: it is many times its other years, and neither its spending nor what it owns went up to match. Shown as filed.", assets: "What it owned is many times the year before, and it didn’t take in that kind of money. It may be mistyped, or property it hadn’t counted before. Shown as filed." };
/** Added to the reasons when the charity is outside Alberta. */
export const ANY_PROVINCE = "The form’s line covers every province and territory together and doesn’t say which.";
/** In place of an amount from governments, when the charity ticked yes and wrote none. */
export const YES_NO_AMOUNT = "Said yes, but gave no amount";
/** In place of a total the charity left empty. */
export const LEFT_BLANK = "Left blank";
/** With every search of charities and non-profits by a program. */
export const HOW_MANY = "At most 20 of each, the largest or first ones. With 20, there may be more: add a word from the name.";
/** What the parts of a charity's record mean, for a program that reads it. */
export const ABOUT_GIFTS =
  "related is the giver's own word. paidOut is set when a gift is far larger than all its giver's own return says it paid out: a mistake on the form, left out of cents and counted in leftOut, never to be quoted as a real gift. formNames: the form names that charity beside this one's number, so either may be meant. byName: the number on the form was missing or wrong, and one charity in Canada has the name. ownNumber: the form gives the giver's own number for who got it. numberNotFound: no charity in these files has the number. cents 0: the form gives no amount. bothWays lists charities it both gave to and got from. That is ordinary between a body and its own foundation.";
/** The same, for its yearly returns. */
export const ABOUT_RETURNS =
  "government null: it said yes to money from governments and gave no amount. revenue, spent, assets or debts null: left blank, which isn't zero. tooHigh and inThousands mark a figure that may be mistyped. Say so if you quote it.";
