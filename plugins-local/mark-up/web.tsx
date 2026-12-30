// The page side: puts the button "Mark up" into the message box of a chat, and registers its key and the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, command, componentOf } from "@earendil-works/pi-roam/v1/web";
import { PictureTool } from "./contract.ts";
import { messages } from "./messages.ts";
import { MarkUp, PictureToolView } from "./tool.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(PictureTool, PictureToolView)]);
	command(self, MarkUp);
	self.contribute(Translations, messages.translations);
});
