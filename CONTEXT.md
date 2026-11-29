# CookBook

A personal and community culinary application for discovering, authoring, generating, scheduling, and tracking nutrition for recipes.

## Language

**Recipe**:
A dish specification containing ingredients, preparation steps, servings, and per-serving nutrition.
_Avoid_: Meal (when referring to the dish itself), GPT response

**Cookbook**:
A user's private library of recipes they saved (as independent snapshot copies), authored, or generated.
_Avoid_: SavedMeals, UserData, Collection

**Catalog**:
The public index of curated and community-published recipes browsable in discovery.
_Avoid_: Public list, search index

**Published Recipe**:
A Recipe in the Catalog shared by an author or curator; saving one creates an independent copy in the saver's Cookbook.
_Avoid_: Shared bookmark, live reference

**Grocery List**:
A user's checkable shopping checklist of ingredients aggregated from scheduled meals or recipes, alongside manually added items.
_Avoid_: Cart, Order, MailBox

**Meal**:
A scheduled eating occasion on a local calendar date and Meal Slot, linking a Recipe with a servings multiplier.
_Avoid_: Recipe (when referring to the dish itself), Plan entry

**Meal Slot**:
One of the daily meal categories (`Breakfast`, `Lunch`, `Dinner`, `Snack`) used to organize scheduled Meals.

**Nutrition Goal**:
A user's daily nutritional targets for calories, protein, carbohydrates, fat, and sugar (each non-negative).
_Avoid_: GoalForm, MacroGoal
