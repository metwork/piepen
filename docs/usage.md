# Using Piepen

| Tab          | What you can do                                                                                                                                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview     | Check available income and how current the bank data is, read what is new, see which accounts have new transactions, open the monthly statement, view transactions per account or group and see the next debits. |
| Transactions | Browse transactions by day with daily totals, search and filter them, correct categories and review possible transfers.                                                                                          |
| Contracts    | See recurring income and expenses by frequency, confirm what Piepen has found and check the next 90 days in the calendar.                                                                                        |
| Insights     | See what came in, what you spent and what is left, month by month. Each topic opens on a page of its own.                                                                                                        |

The eye icon hides all amounts, and the gear icon opens settings. The color scheme follows the device unless you choose light or dark. Both choices are remembered on each device and are not synchronized. Settings also cover the [language](#language), the income period, transactions left to review, categories, merchants, automatic categorization, the names of the account holders, €0 transactions, accounts, the bank sync, sign-in and devices, and notifications. Whatever you choose directly in the list is saved at once. Open data and backup to download a backup, [bring in older transactions from Finanzguru](#older-transactions-from-finanzguru) or export transactions to CSV with an account column.

## Language

Piepen speaks English and German. Choose the language in the first step of the setup or later under **Settings → Language**. It applies to all your devices, to notifications and to the page on which you authorize access to a bank. Installations from before there was a choice stay in German until you change it.

Dates and amounts follow the language, and you type amounts the way they are shown, such as 1,234.56 in English and 1.234,56 in German. The CSV export writes them like that too. Built-in categories are translated. Names you chose yourself and everything the bank reports stay as they are.

## Accounts

Open **Accounts** and select an account to see its balance and when the bank reported it. Select the name to type another one. An empty name brings back the one of the bank. The type decides whether the account counts as an everyday or a savings account.

**IBAN** shows the full number of the account, and the button next to it copies it. Accounts you connected with an older version ask their bank for it once, during the next sync. An account that comes from a [Finanzguru file](#older-transactions-from-finanzguru) takes the number from there. Cards usually have none, so they have no such line.

**Pending** adds up the reservations and says whether the balance already contains them. Booked balances (ITBD, CLBD) reflect posted transactions. Available balances (ITAV, CLAV) may include overdraft facilities. Expected balances (XPCD) are provisional bank figures. The balance forecast assumes available and expected balances already include holds.

Turn on **Mark account as closed** once an account no longer exists at its bank. Piepen then stops fetching it and leaves its last balance out of the total, the forecast and the emergency fund. Its transactions stay, also in the insights. Closed accounts stand at the end of the list under **Closed**. If a bank reports that it does not know an account any more, the same mark is offered next to that message under **Bank connections**. Contracts go on as soon as the next payment comes from another account. One that you entered by hand keeps the closed account until you choose another one. Turn the switch off to bring the account back.

**Sort** changes the order within each group. Expand a bank under **Bank connections** to review consent and connection details.

## News

**News** on the overview says what happened and what needs you. Up to three lines show at first, and the link below them opens the others. Select a line to get to the contract, the transaction or the page it is about. If there is nothing new, the area is not there.

Yellow lines come first and stay until the matter is settled:

- **A bank needs you.** Its consent ends within two weeks or has ended, or it has sent no new data for a while.
- **The money on an account does not last** for the contracts of the next two weeks. The line names the day the account falls below zero and how much is missing. It takes a balance that is at most two days old. Piepen leaves out accounts that are below zero most of the time, such as a card that is settled once a month, and shortages that other deposits covered around this time in two of the last three months.

The other lines go away on their own after a while. The **×** removes one at once, on all devices:

- **Possibly charged twice:** the same amount to the same payee within three days.
- **Payment missing?** A debit is at least seven days late, although the bank has sent data since.
- **New contract recognized:** Piepen found it in the last 30 days. **Confirm** and **Not a contract** answer right there.
- **A contract has become more expensive:** the latest debit is at least €1 above the highest of the three before it. If the amount changes all the time, for example with your usage, it has to double.
- **Unusually high expense:** at least €100 and far more than you usually pay this merchant or in this category. With nothing to compare it with, the limit is €300.
- **A rare debit is due soon:** at least €50 that a contract charges every three months or less often, two weeks ahead.
- **A budget is used up:** the line names the days until the next one begins.
- **A period is over:** what was left of it, from the third day of the new one on.

## New transactions

Transactions that arrive with a sync stay marked until you have looked at them. A red circle on the tab **Transactions** counts all of them, and the circles on the overview count them per account. A folded group of accounts shows the number at its title. In the lists, new transactions stand first within their day and carry a red dot. **Show new ones only** at the top of **Transactions** shows them on their own.

Opening the transactions of an account clears its circle, **Transactions** clears all of them, and opening a single transaction clears that one. If a list is already open when transactions arrive, they stay marked until you tap, type or scroll. The dots remain until you leave the list or return to the app after more than ten minutes. The server keeps the marks, so all devices show the same. The first import of an account, one-time history imports and transactions from a file mark nothing.

## Search and filters

The search field at the top of **Transactions** finds names, references, notes, amounts and dates. If you type several words, all of them have to match. `29` finds every amount between €29.00 and €29.99, `29.50` only that one, and `05/2026` finds the whole month.

**Account**, **Category** and **Amount** next to the search, on a phone below it, narrow the list down. A filter that is on turns green and shows what it is set to, and its cross removes it again. The line below then says how many transactions are left and what they add up to, including pending ones and transfers. An account on its own gets no total, because that would look like its balance. **Reset filters** removes all filters at once and keeps your search.

Transactions of €0, such as notices of the bank or the check of a card, stay out of the lists. Turn on **Settings → Show €0 transactions** to see them.

Under **Amount**, choose **Spending** or **Income** for one direction only. Below that, look for exactly one amount, for everything between two amounts, or for more or less than one amount. **Spending** covers all money that leaves an account, including transfers to your other accounts. Type amounts without a sign. The search and all filters work together.

## Older transactions from Finanzguru

Many banks only deliver the last months. If you have used Finanzguru, its export brings in the years before that. There, tap your profile at the top right and then **Buchungen exportieren** (export transactions). In Piepen, connect your banks first. Then open **Settings → Data & backup → Import transactions** and choose the Excel file. Your browser reads it, and only the transactions go to your server.

Before anything is saved, Piepen shows what the file would add to each account. Turn off an account to leave it out.

- **Add to your accounts** lists the accounts you have in Piepen. They only get what is older than the first transaction from their bank, so nothing counts twice. Piepen recognizes an account by its number. Cards usually have none and are recognized by the transactions that both know.
- **Create missing accounts as closed ones** lists all others, for example those you have given up. They are called by their bank if Piepen knows it, become closed accounts and stay out of the total, as described under [Accounts](#accounts). If you connect one of them to its bank later, it goes on as the same account. One that you excluded from the bank sync is turned off to begin with.
- **Import from** suggests the year from which the file is complete. Before that it often knows a single account, so the insights would show too little.

Transactions in other currencies are left out. A split transaction counts once with its full amount. What you have excluded from your available income in Finanzguru becomes a transfer, so it does not count in Piepen either.

Categories come from the file where Piepen has a matching one. A category of income only counts for money that comes in. Your own rules and contracts take priority, and the automatic categorization does not learn from the file. What stays open waits under **Still to review**. One thing counts more than the rule for a counterparty: the words Miete (rent), Strom (electricity), Gas, Heizung (heating) and Internet in the payment reference. That way the rent and the electricity that you share with the same person stay apart.

Counterparties get the name they have in Piepen, so your contracts continue into the past, and with several years Piepen also finds yearly ones. The file also knows which payments belong to one contract, even if you have paid from another account before. Tags become notes.

**Undo** below the file selection takes an import back at any time. This removes its transactions and the accounts it created, including what you have changed about them. If a bank delivers one of these transactions later, that one takes its place and keeps the category, note and contract.

## Transaction details

Select a transaction to open it. The first block holds what you can change: category, contract and note. The reason for an automatic category stands below it. Another category is saved as soon as you choose it, and a switch takes the place of the reason. It decides whether other transactions follow. For a payment of a contract it reads **Also for other transactions of this contract**, otherwise **Also for other transactions from …** and covers everything with this counterparty, for money received only what else came from there. The line below it says how many change. Select that line to see them, and remove the tick from each one that should stay as it is. The switch and the ticks are saved right away as well. While the window is open, you can take all of this back. **Save** appears once you change the contract or the note. The second block shows what the bank reports.

**Reference** leaves out the long reference number that some banks put in front and folds very long texts. The line is missing if nothing readable is left, for example because PayPal did not name the shop. The original stands under **More options**, next to the merchant code and the switch for transfers.

A transfer names the matching transaction on your other account as **Matching transaction** right below the category. Select that line to open it. The link at the top leads back, and a note you have not saved yet is still there. If you turn a transfer into something else or the other way round, the switch **Also for the matching transaction** decides whether the matching transaction changes along. With the category **Savings** that one stays a transfer, so nothing counts twice.

The chart adds up what you spent there in each of the last twelve months. For money you received it shows what this counterparty paid you instead. The dashed line is the average since the first month with a payment. For income the current month only counts once something has arrived. Tap a month to see what it consists of, or open all transactions with this counterparty from the link below. Transfers have neither a chart nor a contract.

### Sender and recipient

**From** and **To** name your account and the other side as the bank reports it. A transfer between your own accounts shows both of them. Where the bank names nobody, as with some interest payments, Piepen says so.

The account number (IBAN) of the other side stands below its name if the bank delivers one. Card payments usually have none. Click the number, or hold it on a phone, to select all of it for copying.

Older versions of Piepen kept only a hash of this number. The next sync fills it in for the last 14 days, and an older transaction also shows it once a newer one with the same account number has arrived. A one-time history import completes the others as far as the bank delivers them.

## Categories and internal transfers

Piepen checks the counterparty and payment reference locally. Open a transaction to see the matching text or the source of the assignment. For example, “Imbiss” maps to dining, “Baeckerei” to groceries and “Friseure” to hairdressers. Create categories and subcategories with colors and symbols. Subcategories use the color of their main category unless you choose another one. Filtering a parent includes its children.

For otherwise unclassified debits, Piepen compares business types across German spelling variants, split words and common compounds. Longer terms allow one missing, extra, replaced or transposed letter. For example, “Getraenkemark” matches “Getränkemarkt” and “Backerei” matches “Bäckerei”. Ambiguous typo matches within a field are discarded. The fallback runs on existing transactions without another bank sync.

When you correct a category, Piepen learns it for the normalized counterparty name across accounts. The word “VISA”, which some banks put in front of a shop once they book a card payment, makes no difference. A category chosen for money received does not apply to your payments to the same person. One chosen for a payment also covers money received, such as a refund, unless that has a category of its own. Turn off **Also for other transactions from …** for a one-off correction. To leave out only some of them, select the line below that switch and remove their ticks. They stay as they are until you choose a category for them. Neither rules nor the local model change them. Going back to the automatic category forgets a learned one the same way. Confirming an automatic **Membership**, **Donations** or **Gifts** applies to this booking only, because the same payee can receive several of them. The same goes for **Mobile phone** and **Internet & landline**. Learned rules also apply to older automatically classified transactions. An explicit transaction category takes priority.

PayPal collects for many shops and names them in the payment reference, as in “Ihr Einkauf bei Testladen”. Piepen shows that shop in lists and insights, with the PayPal icon in front, and learns a category for this shop only. It makes no difference whether the shop was paid through PayPal or directly. Some references name no shop. A category chosen there applies to this transaction only, unless you turn on **Also for other PayPal transactions without a merchant**. Card payments that Adyen, SumUp or VR Payment collect for a shop work the same way, because their reference starts with the shop, its address and the time. Behind other payment services such as Klarna or Stripe, Piepen finds the merchants of its directory. Older versions learned one category for everything behind a payment service. The update removes that rule and carries your own choices over to their shops.

A payment that belongs to a contract passes its category to this contract only. Other payments from or to the same person keep theirs. It is the same category that the window of the contract shows. It covers past and future payments, takes priority over a learned rule and stays with the payments when the contract is over or you remove it.

Piepen recognizes a transfer to or from another one of your accounts by its IBAN even if the other booking is missing. It retains the account number hash when you remove a bank account. Such a transfer counts neither as income nor as spending, even if you once chose a category for your own name. These payments to your own accounts do count:

- **Your choice.** You chose the category of this transaction yourself, marked it as no transfer or added it to a contract.
- **Savings.** It is a savings plan, or a regular payment with the category **Savings**. What you take from a savings account was saved before, so it does not count again, even if you choose this category for it. If the bank reports the account you save on as a **Current account**, change its type under **Accounts**.
- **A contract that you confirmed.** Other payments to the same account do not count with it.
- **A regular payment to an account that Piepen does not see.** It needs a category you chose for the payee or its contract. So rent that you pay to a shared account of your own still counts as spending.

Regular means at least three payments of about the same amount at a steady interval. Two with exactly the same amount are enough while the third can still come. The money a counted payment brings to the other account is no income. Money from your own accounts only counts as income if you choose another category than **Savings** for the transaction, mark it as no transfer or confirm a contract for it. The payment from the other account then counts as well if Piepen sees it, because you have no more money than before. Check single transactions under **Possible transfers** when Piepen recognizes your name but cannot verify the other account.

A refund reduces spending in the original category on the date the credit is booked. Piepen looks back up to 120 days on the same account for the same merchant. Partial refunds require a matching reference or refund wording. Ambiguous credits stay separate. You can override an automatic match by assigning the credit a category.

Pairing two bookings requires different accounts, equal and opposite amounts, dates at most four days apart and supporting evidence such as a matching IBAN, reference or same-day name. Each entry can belong to at most one pair.

Pairs with weaker evidence appear under **Possible transfers** at the top of **Transactions**. One side has to name you or nobody, or both sides carry a similar name. Pairs that merely share an amount are left out, for example purchases, payments between two strangers and money that went to a third account. Select a side to open its transaction. **Confirm** takes both sides out of income and spending, and **Reject** removes the suggestion for good. Any transaction can also be marked as a transfer by hand. That suits money that only passes through, such as an expense your employer pays back or a loan among friends. Mark both what comes in and what goes out, because one side alone would change income or spending.

## Merchant directory

Piepen comes with a directory of about 2,500 merchants: chains that operate in many countries, and the big ones of each country in the EU, Great Britain, Norway and Switzerland, such as supermarkets, restaurants, fuel, tolls, parking, trains, clothes and hotels. For the countries with the euro and Switzerland it also has the big providers of phone, internet, energy, water and insurance. A merchant without an icon shows the first letters of its name.

Open **Settings → Merchants** to search the directory, show merchants from your own transactions, edit display names and categories, or enter additional statement aliases separated by commas. Another category is saved as soon as you choose it. **Save** appears once you change anything else. Merchants of the same name, such as Jumbo in the Netherlands, Greece and Switzerland, also show their country. Reset an edited built-in to its default or remove a custom entry. Changes are stored with your financial data. They apply to earlier debits as well. Transaction details retain the original bank name and reference. Contract identifiers and transaction IDs stay unchanged.

**Choose your own picture** in the window of a merchant replaces its icon with a picture of yours, for example a logo or a photo. Your browser turns it into a small square icon: a logo stays complete, a photo is cropped to its middle. The original file stays on your device, along with details such as the place of a photo. The icon is stored with your financial data, so all devices show it and backups contain it. A picture alone changes no category, and **Remove picture** brings the former icon back. For a merchant that Piepen does not know, choose **Add merchant** first.

The directory matches whole words and phrases in the payee and then the reference. This can identify a merchant behind PayPal, Klarna, Stripe or SumUp when the statement contains a recognizable name. A processor name alone cannot identify the merchant. Manual assignments take priority. For unknown merchants Piepen also accepts optional four-digit merchant category codes from bank data where supplied. It never interprets a bank transaction code as an MCC. See the [Visa merchant category reference](https://www.visa.com/vcom-assets/content/dam/VCOM/download/merchants/visa-merchant-data-standards-manual.pdf).

Some names are a merchant in one country and something else in another. Praxis is a chain of DIY stores in the Netherlands and a doctor's practice in Germany. Such a name only counts at the start of the payee, and only for payments in the countries of the merchant. Behind PayPal, or if the bank just says “Kartenzahlung”, the start of the shop's name in the reference counts instead. The name of a provider has to be complete: Hera supplies energy in Italy, a “Hera Ristorante” does not. The country comes from the text of the transaction, such as `/Utrecht/NL` or an amount in Danish kroner. Otherwise it comes from the address or the account number of the payee, if the bank delivers one, and finally from your own account.

Where the directory has no entry, words such as Bäckerei, Boulangerie or Farmacia tell the kind of shop. Piepen knows them in 23 languages. A word that is also a surname or means something else in another language only counts for purchases in the countries of its language, for example the Dutch “Kapper”.

Other words tell what a payment is for, in the same languages: “Loyer” and “Huur” mean **Rent**, “Salaire” and “Nómina” **Salary**, “Belasting” **Taxes & duties**. Piepen knows them for salary, pension and benefits, interest, rent and housing costs, loans, taxes, energy, phone, insurance, bank fees and cash. A word with another meaning somewhere only counts in the payment reference, and only in the countries of its language. That is your own country or the one of the other side. English counts everywhere.

Some banks have no field for the payee and write everything into one text, such as `CARTE 12/03/26 TESTLADEN CB*1234`. Piepen then leaves out how somebody paid, dates, amounts and numbers. What remains is the name of the transaction, here “TESTLADEN”. It counts for merchants, categories and contracts like a payee from the bank, and it stays the same every month. The window of the transaction still shows the whole text. A text that names nobody stays as it is, for example a fee or a cash withdrawal.

Marks and other alphabets make no difference to all of this or to the search. `MALPKA` also finds “Małpka”, and `FOURNOS` finds “Φούρνος”.

Supermarkets and bakeries use **Groceries**. Cafés, restaurants and food delivery use **Restaurants**. Music and video services share **Streaming**. AI services, software, cloud storage and other online subscriptions use **Digital services**. Drugstores, cosmetic studios and nail studios use **Drugstore**, hairdressers use **Hairdresser**. Dues of clubs, unions and parties use **Membership**, while gyms use **Sports**. Electricity and gas suppliers use **Electricity & gas**. Rent that you pay uses **Rent**, rent that you receive uses **Rental income**. Cinemas use **Cinema**. Bike shops and bike leasing use **Bicycle**, rented bikes and cars use **Taxi & sharing**. Phone companies use **Mobile phone**, unless the payment reference names a landline, DSL, fiber or cable connection. That and companies which only offer connections at home use **Internet & landline**. Brokers and savings plans use the main category **Savings**, which keeps them apart from everyday spending. Donations use **Donations**, also those to a club or party, and presents use **Gifts**. The payment reference tells dues from donations. Without a hint there, payments to clubs and parties count as dues and payments to charities as donations. Taxes use **Taxes & duties**, the German broadcasting fee uses **Broadcasting fee**, cash withdrawals use **Cash**, and cash that you pay in uses **Cash deposit**. Water, waste and service charges use the main category **Housing**. Some categories of older versions had German names only. Assignments to **KI-Abos**, **Software**, **Cloud-Dienste** and **Finanz-Apps** migrate to **Digital services**, **Körperpflege** to **Drugstore** and **Domains** to **Hosting & servers**.

Two former categories became two each: **Geschenke & Spenden** is now **Gifts** and **Donations**, **Internet & Mobilfunk** is now **Internet & landline** and **Mobile phone**. Your assignments, rules, contracts and earlier imports move to the one that the payment reference or the payee speaks for. Without any hint they move to **Gifts** or **Internet & landline**. A budget goes on with the one that costs more. Rent received that you had filed under **Rent** moves to **Rental income**. Bicycles from an earlier Finanzguru import move from **Transport** to **Bicycle**. Cash that you paid in and had filed under **Income** or **Cash** moves to **Cash deposit**.

There are 14 main categories: Children, Drugstore, Finances, Food & drink, Health, Housing, Income, Insurance, Leisure, Lifestyle, Other, Pets, Savings and Transport. Data from older versions moves to this structure once. Subcategories that you placed elsewhere stay there, and you can change the main category of each subcategory in the settings.

Several main categories have subcategories that Piepen fills automatically:

- **Housing:** Rent, Electricity & gas, Broadcasting fee, Mortgage, Household, DIY & furniture, Internet & landline
- **Transport:** Fuel & charging, Public transport, Car, Bicycle, Taxi & sharing
- **Income:** Salary, Refunds, Child benefit, Pension, Investment income, Government benefits, Rental income, Cash deposit. These only apply to incoming money.
- **Health:** Pharmacy, Doctor & treatment
- **Pets:** Pet food & supplies, Vet
- **Children:** Childcare, School & tutoring
- **Leisure:** also Sports, Books & newspapers, Membership and Cinema
- **Lifestyle:** also Clothing, Electronics, Hairdresser, Gifts and Mobile phone
- **Finances:** also Loan and Donations

Bookings that Piepen categorized automatically move to the matching subcategory. Your own assignments and learned merchant rules stay as they are.

The local SVG paths and brand colors in `web/logos.mjs` and `scripts/logos.mjs` come from [Simple Icons v13.21.0](https://github.com/simple-icons/simple-icons/tree/13.21.0) ([CC0](https://github.com/simple-icons/simple-icons/blob/13.21.0/LICENSE.md)). Brand marks belong to their respective owners. See the [Simple Icons disclaimer](https://github.com/simple-icons/simple-icons/blob/13.21.0/DISCLAIMER.md). Other entries use initials. Displaying logos makes no third-party requests.

Bank accounts and connections show an icon too. The icons ship with Piepen in `web/banks/`, so displaying them makes no third-party requests. `web/bank-list.mjs` maps bank names to icons. Some only count in certain countries, because a Raiffeisen bank in Austria has another icon than one in Germany. Banks without an icon show a general bank symbol. `npm run bank-icons` collects missing icons from the banks' own websites, the app icon or favicon each site declares, and stores them as PNG files of up to 192 px. Pass slugs to refresh only some banks, or `-- --all` to refresh all of them. Review the result before committing, because websites change. Bank names, logos and icons are trademarks of their respective owners and are shown only to identify the bank.

Merchants and common payment services such as PayPal, Klarna or SumUp use icons from `web/shops/` in the same way. `scripts/shop-sites.mjs` lists the merchants' websites and `web/payment-providers.mjs` the payment services. `npm run shop-icons` collects these icons. Run `npm run build` afterwards, because `Piepen.html` contains the icons of its example data. Both scripts fall back to Google's favicon cache for sites that refuse scripts or load their icons by script, and they leave out icons smaller than 57 px. For each gap they print the reason. A booking shows your own picture of the merchant first, then the merchant's icon, then that of a payment service named in it, then the Simple Icons logo, then initials. Names, logos and icons are trademarks of their respective owners and are shown only to identify the merchant.

## Local category learning

Open **Settings → Automatic categorization** to turn learning on or off and to review unresolved transactions. As long as there are any, **Settings → Still to review** leads straight to them. **Status** says how many examples are still missing or how many merchants Piepen has learned from, and how many transactions it has sorted by itself. Learning is enabled by default. It requires examples from at least six distinct normalized merchants and two categories. Confirm a suggested category or choose one with learning enabled. Transfers, generic income, salary, refunds, miscellaneous entries, one-off corrections, unconfirmed predictions, categories from a Finanzguru export and payment services that name no shop are excluded. Existing merchant rules also supply labels.

A transaction that nothing fits keeps the general category for income or miscellaneous spending. It counts as unresolved until you select **Confirm** or choose another category. The switch below extends this to the counterparty's other transactions in the same direction that nothing fits, including future ones. Whatever Piepen recognizes still takes precedence.

You never have to start the learning yourself. The server trains in a Node.js worker after bank imports (including historical data), after five new corrections and when the previous run is at least 24 hours old (checked on startup and hourly). Removing examples can trigger an earlier refresh. Until it is done, the previous scores stay in place. The standalone version trains locally while open. No external ML service, GPU or separate container is required. Each run rebuilds the model from up to 4,000 recent examples, capped at eight per merchant. Scores are saved alongside the transactions. Model weights are discarded after scoring.

Multinomial logistic regression uses binary TF-IDF features from merchant names and payment notes (words and character sequences), amount ranges, direction and recurrence. Behind a payment service only the name of the shop counts, because the rest of the text is the same for all of them. Explicit assignments, learned merchant rules and exact text matches take precedence. With sufficient text overlap and matching direction, a score of at least 85% applies the prediction ahead of approximate spelling matches. Scores from 50% up to that threshold can be reviewed as suggestions.

## Insights

**Insights** starts with the current period: income, spending, savings and what is left. Below follow the largest spending categories, the forecast and one tile with the headline figure of every other page. The arrows lead to earlier periods. Each entry opens a page of its own, and the back button returns to where you came from. All periods follow the setting for available income, except the year in review.

Spending means the same on every page: booked payments, reservations and contracts still due in the period. Internal transfers and savings do not count as spending.

- **Monthly statement** splits the period into income, contracts, savings and other spending. Other spending unfolds into its categories. Savings unfold into the subcategories you have added and, for everything else, into the payees. Select a line for its transactions. Below follows what was left in the last six complete periods. **Show older** adds the periods before them, one year at a time.
- **Spending** compares each category with the median of up to six complete periods before it, so a single large purchase does not shift the usual amount. During the current period the comparison uses the usual amount by the same day. Contracts are compared with the amount that was to be expected after their earlier payments, see [Recurring payments](#recurring-payments). Select a category for its course, subcategories and transactions. Another column of the course shows those of its period.
- **Budgets** set a limit per category and period. Subcategories count towards their main category, and contracts still due are taken off right away. From the fifth day on Piepen extrapolates the other spending and names the day the budget runs out.
- **Emergency fund** aims at three regular monthly incomes, rounded up to the next €500. The monthly income is the median of the salary, pension, child benefit and government benefits in up to six complete periods, so a bonus does not raise the target. The money on all accounts counts unless you select some of them.
- **Savings rate** is the share of income that was not spent, with the median of up to twelve periods as the headline figure. Savings plans and transfers to your own accounts count as saved.
- **Fixed costs** adds up running contracts per month and year, shows their course over twelve months and lists contracts that became more expensive.
- **Unusual activity** lists transactions of the last 30 days: the same amount to the same payee within three days and amounts far above the usual ones. New merchants from €20 follow once three months of history are available.
- **Year in review** sums up a calendar year and compares it with the same days of the previous year when that year is fully covered.

A usual value only considers periods for which all accounts used for everyday spending have transactions. If fewer than two such periods exist, Piepen uses the longer but incomplete history and says so.

## Available income

Choose the period under **Settings → Available until**: **end of the month** for the calendar month or **payday** for the pay cycle.

- **Calendar month** starts on the first day of the current month and ends on the last.
- **Pay cycle** starts on the last booked payday and ends the day before the next expected salary. Without an established series, Piepen estimates the next payday one month after the deposit. If the salary is late, the period only resets when it arrives, and it does not count until then. With two employers or after a change, Piepen waits five days for a missing salary and then goes by the next one. Less than half of it from the same employer, such as a refund, starts no new period. If the bank has already booked it for a later day, the period ends the day before. A salary that is only reserved can end the period earlier, but not extend it. It counts as income once it is booked. The period is named after the month most of it falls in.

Available income includes booked cash flow, outstanding recurring payments and current bank reservations. The lines of the monthly statement open a list that names **Still expected**, **Pending** and **Already booked** separately, each with its sum. The balance forecast assumes fallback available and expected balances already include holds. The monthly calculation uses transaction amounts independently of the reported balance.

A card purchase counts in the period of the bank’s estimated posting date while pending. Unsettled reservations stay in the current calculation once due. Only posted transactions count in past periods. When the bank supplies the final posting date, Piepen recalculates the affected periods, even across a year boundary.

Every reservation counts exactly once, like the booking it becomes. It settles a contract payment on the same account, with the same partner and a compatible purpose, that is due within five days and differs by up to half from the planned amount or from the last payment. Without other payments to that partner, a higher amount or a longer delay does not matter either, nor does a lower amount for a streaming, AI or hosting service. A salary of about the usual amount can come up to two weeks early, even if the employer also pays bonuses. The contract then shows **Pending** with the date of the reservation and is not overdue. What the bank reserves between two dates of a contract counts on top, as described under [Recurring payments](#recurring-payments). Contracts entered by hand follow their own rule, described below for postings. If the due date and the reservation lie in different periods, the reservation decides. While the salary is late, reserved debits already count as spent and reserved credits wait for their booking.

Before weekends and holidays, banks often book a payment for the next working day. It counts at once, in the period of that day, and settles the contract it belongs to. The balance forecast assumes the reported balance already contains it.

Each successful live sync replaces the previous reservation snapshot. A stable entry reference already present in booked history wins over a simultaneous hold. Banks that return overlapping records without a common reference can temporarily overstate expenses. Reservations never enter training or recurring payment detection.

You can choose the category of a reservation before it is booked. The choice is saved right away, outlasts every sync and moves on to the booking, which Piepen recognizes by the account, the shop, the amount and the day. If the bank corrects the amount, as with a fuel pump that reserves more than it books, the shop and the day of the purchase are enough. Everything else can be edited once the payment is booked.

Add other spellings of the account holders' full names under **Settings → Account holders**. Piepen uses linked account identifiers and matched transfers to identify potential own payments. Unconfirmed recurring series matching an owner go to **Contracts → Review** instead of the schedule. Confirm a real contract or reject the suggestion. Payments whose category you chose yourself, such as the rent to a second account holder, are planned without that. A name alone cannot exclude an unmatched booking.

The available amount uses the selected period. It excludes estimated everyday spending, internal transfers and opening balances. The next salary belongs to the next pay cycle. Expand any nonempty subtotal to inspect booked transactions or individual scheduled payments.

Unpaid dates remain overdue within the current period. The same goes for the next debit of a contract that was due in the last five days before the period, because the bank may book it a little later. The calendar retains each due date. The first future balance in the forecast includes payments already due. To leave out a single date, open the payment on the overview, in the calendar or in the forecast and turn off **Include this payment**. The calendar and **Not counted** in the monthly statement still list it, and the same switch brings it back. This does not cancel the contract or hide an actual booking. For a manually scheduled contract the posting must match the account, counterparty and direction, from four days before the due date until the next early payment window. A salary can come up to two weeks early if the one before has come. An amount that differs by more than about 15 %, but no more than half, only counts within four days of the due date.

The estimate covers all accounts and can be negative. An individual checking account may have less money available. **Insights → Monthly statement** separates income, contractual spending, savings, other debits and excluded items. You can add private notes, toggle transfers and view twelve months of payments with a counterparty from a transaction. The forecast review shows the average absolute amount error for matched payments.

## Recurring payments

Piepen groups transactions by normalized counterparty, account and direction. It looks for intervals of 1, 2, 3, 6 or 12 months with four days of tolerance. Amount changes over 15% require three regular dates or manual confirmation. A salary can also come up to two weeks early or late once, for example before Christmas. It counts once then, and the next one stays expected on the usual day. This takes two other regular payments of about the same amount, or three if their amounts differ. If the next one keeps the interval to the new day instead, the payday has changed. Other payments to or from the same counterparty stay out of a series with a steady amount. Payments that a service such as PayPal or Adyen collected for different shops do not make a contract. One behind such a service carries the name of the shop of its latest payment.

A payment between two dates of a contract with another amount, such as a refund from the employer or a repair paid to the landlord, does not belong to it. The next date and the expected amount stay as they are, and the payment counts on top. Near its date, an amount of at least half the usual one counts as the payment of the contract: from five days before, for a salary from 15 days before, and any time after it. If the employer also pays bonuses or a second salary, one that comes more than five days early needs about the usual amount, and the salary category unless the amount is exactly the same. Otherwise it only counts once the usual payment has not come five days after the date. Less than half within five days of the date replaces the usual payment only if that has not come five days after the date. If it goes to a streaming, AI or hosting service that debits nothing else, it counts at once, for example after a change of plan or when a balance covered a part of the price. A contract that moves to another day with another amount follows once the second payment arrives there. A payment you add to a contract yourself always belongs to it.

Two similar purchases in everyday spending categories generally need a subscription indicator. Irregular suggestions enter the forecast only after confirmation.

**Contracts → Review** collects everything Piepen is not sure about. Below each detected contract stands the reason for it, and you answer right there with **Confirm** or **Not a contract**. In the list of contracts, **Not confirmed** marks those that still wait for an answer. If there is more than one contract or suggestion with a counterparty, each answer is only about the payments shown there. After **Not a contract** Piepen only asks again if later payments look like a contract. The page also asks about three special cases:

- **Possible duplicates** and **Parallel subscriptions** show two series with the same provider and amount, on different accounts or on two days of the month. Decide whether they are one contract or two. One contract keeps the bookings of both and plans only one of the debits. Two contracts get names of their own.
- **Payment missing?** names a debit that is at least seven days late, once the bank has sent data since. The contract may be over, the payment may come later, or its amount, day or interval may have changed.

To link a transaction to an existing contract, open **Contract** and select **Assignment**. The list shows active contracts on the same account with the same payment direction. Search by name or displayed amount, check the interval and next payment date, then select the contract and save.

To begin a contract with a single transaction, open **Contract** in the transaction, choose **Create new contract** under **Assignment**, select the **Interval** and save. This also works if you previously chose **Don’t assign**. If the counterparty already has contracts, or a payment service collected the money, the new one takes this payment and those that continue it at the same shop. The others keep their bookings, names and settings. **Not a contract** under **Interval** then only covers this payment and those like it. Without other contracts it covers all payments to the counterparty, and so does the interval if they keep their distance.

You can also add a contract before the first payment. **Add contract** only asks for the counterparty, as the bank calls it, and the amount. Everything else is set already and can be changed. While you type, Piepen offers counterparties of earlier bookings that belong to no contract yet. Choose one to take over its name, amount, account and date. The top says what is still missing, and the category and the bookings that will belong to the contract are in sight before you save. For a salary, choose **Income** and the salary category. Several contracts can share an account, counterparty and direction. Their dates and amounts help distinguish them. A confirmed contract keeps its bookings when you add another one. The new one gets what is booked on its own dates, and earlier bookings that are out of step with the confirmed one. Add or remove single bookings when the match is ambiguous. A booking up to four days early can satisfy a scheduled manual payment, a salary up to two weeks early. Planning creates no transactions and leaves the current balance unchanged.

Select a contract to change it. Another category is saved as soon as you choose it and does not confirm the contract. **Save** appears once you change anything else. The top shows the name, amount and next payment and follows every choice, so you see what saving leads to. Select the name to type another one. An empty name brings back the automatic one. The amount and the day of the month follow the bookings until you choose fixed ones. **Transactions** lists what belongs to the contract. Unfold it to open, remove or add bookings. The contract keeps its name and category. **Remove contract** at the bottom asks first. It ends the planning and keeps all bookings. Other contracts with the same counterparty stay. A contract that is not confirmed yet first asks whether it is one and names the reason. If it is a mere suggestion that does not count yet, its category waits for your answer.

For detected series, the account, direction and counterparty come from the bookings. For contracts entered by hand you choose them yourself, and the first payment sets the day of all others. Once there are bookings, they tell the direction. Bookings you assigned yourself stay when you change the counterparty or account. If the payments of a contract move to another account, it goes on there with its name and settings. It keeps them when you remove the old account.

Explicit plan amounts take priority. For payroll, Piepen uses the latest of three consecutive similar payments, allowing up to two higher deposits after them as possible bonuses. Otherwise Piepen looks for a frequent amount or the median in up to twelve deposits. This heuristic can miss salary changes. Other series use the last charge or the middle one of the last three, whichever is higher. So a higher price counts at once, while a single lower debit, for example when a balance covered a part of the price, changes nothing until a second one follows. For money received it is the lower of the two. Before the third payment the last one counts. Automatic series with at least three recent banking-day postings can move around weekends and TARGET holidays. Their day of the month is the one that explains the latest postings, up to six, whether the bank books before or after the days it is closed. Rent that is due on a Saturday, January 30, and booked on Monday, February 1, counts in February. Explicit schedules keep their selected dates. Price increases of at least one cent reflect actual debits and may include variable charges.

The optional end date is the **last day a payment may be due**. Set a past or future date to stop forecasting later payments. The cancellation filter lists dated contracts. Contracts without future payments remain editable. Remove the end date and save to resume planning. This only changes Piepen's projections and preserves transaction history.

## Daily forecast

Forecast all accounts or one account for 30, 60 or 90 days. Piepen identifies the lowest balance and the first day below zero. Future internal transfers are excluded. Explore the chart by touch, mouse, arrow keys, Home or End. Unfold **Day by day** for the balance and the payments of each day. Red and green mark recurring debits and credits. A purple ring marks the lowest daily balance. The chart nets payments on the same day.

- **Fixed costs** uses recurring payments on their expected dates.
- **Realistic** also estimates everyday expenses by category. The tile under **Insights** uses this model.
- **Cautious** raises everyday estimates by 15–60% according to weekly variation, with a 45% fallback for limited history. The shaded range illustrates higher and lower spending scenarios. It does not represent a probability.

The model uses up to 90 days of history. After six weeks, recent spending receives greater weight with a 45-day half-life. Four similar purchase dates spaced 7 or 14 days apart can establish a pattern. Otherwise, at least four spending days and four weeks of history allow weekday weighting. Three salary deposits and eight weeks of history allow adjustments for the week after payday.

With little history the model spreads spending evenly. After four full weeks, the model caps unusually expensive weeks at twice the median weekly amount. If the median is zero, it needs at least three weeks with spending to estimate a cap. One-off expenses and short histories can still distort results.

## Forecast accuracy

The server keeps the latest realistic total forecast for 1, 7, 30, 60 and 90 days ahead per Berlin calendar day. It checks hourly and updates today's snapshot on save. The encrypted archive includes today and up to 90 previous days and is part of backups. Changing the account set restarts comparisons. Standalone mode records snapshots only on save. The demo keeps no history.

Compare earlier projections with the current total balance under **How accurate is the forecast?** on the forecast page. Pending transactions can change the difference during the day. After 21 completed daily comparisons, Piepen can correct recurring category errors by up to 20%. At least two unambiguous date comparisons can shift a due date by up to four days. A manually chosen day takes priority.

The 30-day backtest highlights uncategorized spending and reruns the current rules using only earlier transactions. It reconstructs the starting balance from today's total and recent activity. Matches require the same counterparty, account and direction within four days. Amount differences affect the balance comparison.

## Device sync and notifications

SQLite stores financial data, bank connections, sign-in data and push subscriptions in separate encrypted records. Accounts include their number, and transactions include the number of the other side. Server mode does not write new financial data to local storage. Previous local copies remain at their original browser origin. An empty server can import them from account management in the same browser at the same origin. Switching between `127.0.0.1` and `localhost` changes the storage origin.

Every change is stored on the server as soon as it is saved. Active devices check for updates every 15 seconds and when returning to the app. Open forms and a search you are typing stay intact during background refreshes. If a bank sync or another device saved in the meantime, Piepen merges your change into the newer data and saves again. New and removed transactions, other fields and other categories all combine. Only when both sides changed the same value differently, for example the category of one transaction, is your save rejected. Piepen then reloads the saved version and asks you to repeat the change.

Push notifications cover higher contract debits and unusually high expenses from the past seven days, and bank consents that end within two weeks or have ended. The rules are those of the [news](#news), and a tap opens the overview, where the line says what it is about. Neither the initial import nor one from a file sends alerts. Messages omit merchant names and amounts. Subscriptions persist after sign-out. Disable push and sign out before handing a device to someone else.
