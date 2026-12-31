// The sheets of the page, one at a time: which one a button opens.

import { createContext, useContext } from "react";

/** A sheet of the page. */
export type Dialog =
	| { readonly kind: "new-view" }
	| { readonly kind: "rename-view"; readonly view: number }
	| { readonly kind: "new-table" }
	| { readonly kind: "rename-table" }
	| { readonly kind: "new-field" }
	| { readonly kind: "edit-field"; readonly field: number }
	| { readonly kind: "import" };

const DialogContext = createContext<(dialog: Dialog) => void>(() => {});

/** Gives the way to open a sheet to the parts below it. */
export const DialogProvider = DialogContext.Provider;

/** Opens a sheet of the page. */
export function useDialog(): (dialog: Dialog) => void {
	return useContext(DialogContext);
}
