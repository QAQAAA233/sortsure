The rules are each city's open data: Toronto's Waste Wizard table (2,206 items) and Taipei's recycling classification table (11 categories with collection days). A rule set is one JSON file, so adding a city means writing one import script.

An answer is made in five steps.

1. Look. The AI reads the photo or text and names the item and its parts.
2. Retrieve. Plain code finds the 16 most similar rules in the city's data.
3. Choose. The AI picks one rule, copies a sentence from it, and says which of the rule's conditions apply, for example "black or compostable plastic goes in the garbage".
4. Check. Code, not the AI, checks that the rule exists, that the quote appears word for word in that rule, that the bin is the one the rule gives or the one a condition sends the item to, that every condition has a fact behind it (seen in the photo or answered by the person), and that the rule is about the item.
5. Show, ask or stop. A failed check goes back to the AI with the reason, up to four rounds. A condition nobody can settle becomes one question to the person. If nothing passes, there is no answer.

The steps on the answer card are the city's own sentences, copied by code. The AI never writes the instructions you read.
