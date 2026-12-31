/**
 * The German dictionary, in one file per part of the app. English text → German.
 *
 *   common   words used everywhere (navigation names, Cancel, Save…)
 *   vault    the app shell, the vault, filters, collections, cards, imports
 *   recipe   the recipe drawer, cook mode, printing, sending, the inbox
 *   cooked   the cooked history: the line in the recipe, the card, its sheet
 *   pictures pictures of dishes in every style: the collage, the overview, the label
 *   create   adding a recipe, suggestions, Plan, Einkauf, the public pages
 *   account  sign-in, the account menu, Settings, feedback, load failures
 *   admin    the admin dashboard and the release notes
 *   cups     Admin → System → What a cup weighs: the card and the names on the list
 *   facts    the jar's food facts and greetings
 *   server   messages the server writes in English (errors, import failures)
 *
 * `common` goes last so that its wording wins wherever a key was repeated.
 */
import common from './common';
import vault from './vault';
import recipe from './recipe';
import pictures from './pictures';
import cooked from './cooked';
import create from './create';
import account from './account';
import admin from './admin';
import cups from './cups';
import server from './server';
import facts from './facts';

export const fragments: Record<string, Record<string, string>> = {
  vault, recipe, cooked, pictures, create, account, admin, cups, facts, server, common,
};

export const de: Record<string, string> = Object.assign({}, ...Object.values(fragments));
