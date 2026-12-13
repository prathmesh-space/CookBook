# CookBook

A personal and community culinary application for discovering, authoring, generating, scheduling, and tracking nutrition for recipes.

## Language

**Recipe**:
A dish specification containing ingredients, preparation steps, servings, and per-serving nutrition.
_Avoid_: Meal (when referring to the dish itself), GPT response

**Cookbook**:
A user's private library of recipes they saved (as independent snapshot copies), authored, imported, or generated.
_Avoid_: SavedMeals, UserData, Collection

**CookBookApp**:
The unified application module that enforces CookBook's rules—session access, Recipe publishing and Variation attribution, Public Profile Top 3 pinning, and Grocery List aggregation—above the persistence seam.
_Avoid_: Cookbook (when referring to the application module rather than a user's private Recipe library), AppBackend service

**Imported Recipe**:
A private Cookbook Recipe clipped from an external URL or pasted text with source attribution, kept non-publishable unless adapted into a Variation.
_Avoid_: Scraped post, public repost

**Variation**:
A custom Cookbook Recipe duplicated from an existing Recipe so the user can modify it freely and optionally publish it with attribution to the original public Recipe.
_Avoid_: Fork, live override

**Private Note**:
A user's standing, owner-only kitchen scratchpad attached to a Recipe, kept separate from public views and Cook Log entries.
_Avoid_: Public comment, recipe summary

**Cook Log**:
A user's private, chronological record of "Cooked It!" sessions for a Recipe, each with a timestamp and optional session note.
_Avoid_: Activity feed, public review

**Public Profile**:
A creator's public profile page displaying their handle, bio, social links, Top 3 favorite public Recipes, and Published Recipes.
_Avoid_: Private settings, account

**Catalog**:
The public recipe library whose default view surfaces a handful of random picks, with full search and filtering across both curated and community Published Recipes.
_Avoid_: Public list, search index

**Feed**:
The public social stream of user-generated Published Recipes, supporting likes, comments, sharing, and links to creator profiles.
_Avoid_: Catalog, timeline, blog

**Published Recipe**:
A Recipe shared publicly by an author or curator in the Catalog or Feed; saving one creates an independent copy in the saver's Cookbook.
_Avoid_: Shared bookmark, live reference

**AI Chef**:
An assistant workspace that generates structured Recipes tailored to a user's Meal Slot, available ingredients, and dietary constraints for saving into their Cookbook.
_Avoid_: Chatbot, prompt playground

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

**Cooking Mode**:
A focused, hands-friendly step-by-step view for actively preparing a Recipe, keeping the screen awake and displaying kitchen-readable fractions and inline Step Timers without persisting step progress to the server.
_Avoid_: CookView, KitchenOverlay

**Step Timer**:
A device-local countdown extracted from a Recipe step's duration expression (or started manually during Cooking Mode), running concurrently on the user's device without cross-device server sync.
_Avoid_: ServerTimer, BackgroundJob
