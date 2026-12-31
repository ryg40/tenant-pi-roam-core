# Diagram Creator

Turn the tables of [the plugin Architecture](#fill-the-diagram) into a diagram that you can put into a presentation. The page draws the diagram from the records by itself. You place nothing by hand. Only an owner of the Pi can open it, at `/?app=tenant.diagram-creator.diagrams`.

The plugin needs no setup. Without Architecture, or while its tables are empty, the page says what is missing and shows an example with invented data.

## Make a diagram

1. Press **Diagram Creator** in the title bar.
2. Choose **All records**, or one of the views that you made in Architecture.
3. Choose a [template](#choose-a-template).
4. Choose the level of detail:

	| Level | Shows |
	| --- | --- |
	| **Overview** | Each group with its number of records and its main logos |
	| **Services** | A card for each record |
	| **Detail** | One group or one host, with its parts, guests, apps, and addresses |

5. Choose a style.
6. To go one level down, press a group. Press a host to see what runs on it.
7. To read small text in a large diagram, press **Full size**. The button is there when the window is at least 640 pixels wide.

The address of the page keeps the view, the level, the template, and the style. In a window less than 640 pixels wide, the groups stand below each other, without lines.

## Choose a template

| Template | Shows | Levels |
| --- | --- | --- |
| **All** | Every record, by group | **Overview**, **Services**, **Detail** |
| **Network** | The path from the internet over the gateways, switches, and access points to the devices | **Overview**, **Services** |
| **Compute** | A tall panel for each host, with its guests, accelerators, and hardware. Storage and backup stand below the hosts | **Overview**, **Services**, **Detail** of a host |
| **Services** | The apps by group, each with the name of its host. The way in stands above them, and the parts that they share stand below them | **Overview**, **Services** |

When you press a group in **Network** or **Services**, the page opens its details in **All**. [Which records a template shows](#which-records-a-template-shows) has the rules.

## Choose a style

**Light keynote** is always light, and **Dark executive** is always dark. **Like the theme** follows the theme of Pi Roam. The style counts for the page and for the files, so you can save a light diagram from a dark Pi Roam.

## Save it

**SVG** and **PNG** save the diagram that you see, in 16:9. The PNG has 3840 x 2160 pixels. A phone saves the same wide diagram.

**Hide names and addresses** replaces what could name a person, a host, or a place. It changes the page and the files:

- A device or a computer gets its kind, such as "Server".
- An app, a container, a virtual machine, or a part of a computer gets the product name of the logo that it shows. Without a logo, it gets its kind.
- When several records would have the same name, each one also gets a number, such as "Server 1".
- A kind that you added yourself becomes "Thing", a group becomes "Group 1", and a network becomes "Network 1".
- Of the processor, only a product name that the plugin knows stays, such as "AMD". Of memory and storage, only amounts such as "64 GB" stay.
- All other text is left out, such as addresses, models, ports, and roles.

Warning: look at the file before you give it away. The logos, the product names, the groups of the plugin, the amounts, and the number of records stay. They can also tell somebody something.

## Fill the diagram

The records come from the plugin `tenant.architecture`, from each table that has the field **Group**. The page uses these fields:

| Field | Use |
| --- | --- |
| **Name**, **Model**, **Address** | The two lines of a card |
| **Group** | The panel of a card. Records of the group Compute Platform with the kind Server are the hosts in the band |
| **Kind** | The order in a panel, and the drawn device |
| **Runs on** | The gray lines, and the level **Detail** of a host. Each other group gets a gray line when one of its records runs on a record of the group Compute Platform, directly or through other records. All of these records must be in the view |
| **Connected to** | The blue lines, from the group that most records of other groups are connected to. The group Compute Platform does not count for this |
| **Logo** | A short name such as `docker`. Without it, the page looks for a logo by **Name**, **Model**, and **Vendor** |
| **CPU**, **Memory GB**, **Storage**, **System**, **Network**, **Role** | The figures of a host, and the lines of a card in **Detail** |
| **Port** | The port on a card of the template **Network** |

A change in Architecture shows without a reload.

## Which records a template shows

The templates use only what the records say. They never guess a link.

**Network** reads **Connected to**, **Network**, **Port**, and **Address**:

- Records of the kinds Gateway, Switch, and Access point make the path. The card **Internet** is not a record. It stands before each gateway that is connected to no other gateway.
- A record that is connected to a device stands beside the path, in the panel of its group. Its card names the device and the port.
- With up to nine such records, each link has a line of its own when no two lines would touch. Otherwise one line leads to each group.
- It does not matter which end of a link has the record of it, the switch or the device.
- A record without such a link stands in the panel of its network. Without a network, it stands in the panel of its group when it has another link, such as that of an app to its database, and its card names the other end. Else it stands in **No connection recorded**.
- An app, a guest, or a part without a link to a device and without a network has no card when it runs on a record of the view. The card of that record counts it, such as "4 run here". This also holds for an app that is linked only to another app or a database.

**Compute** reads **Runs on**, **Kind**, **CPU**, **Memory GB**, and **Storage**:

- A host is a record of the kind Server or Instance, or another device that something runs on. It runs on nothing itself.
- A record of the kind Part is an accelerator when its name or model says so, such as "GeForce" or "TPU". Other parts stand under **Hardware**.
- Records of the kind Storage and of the group Backup stand below the hosts when nothing runs on them.
- A virtual machine or a container without a host stands in **No host recorded**.
- A line from the storage to a host needs a recorded **Connected to** between the storage and the host, or something on the host.
- The template shows no use of memory or processors, because the tables have no such figures.

**Services** reads **Kind**, **Group**, **Runs on**, **Connected to**, and **Logo**:

- An app is a record of the kind App or Function. A container, a virtual machine, or an instance on which nothing runs also counts as an app.
- **Way in** has apps of the groups Network Infrastructure and Access and Secrets. Their logo is that of a reverse proxy, a sign-on, or a remote access product, or an app of another group is linked to them.
- **Shared parts** has records of the kinds Database, Bucket, and Storage, those of the group Backup, and each app that at least two other apps are linked to.
- A line from **Way in** or **Shared parts** to a group needs a recorded link between two of their records. Links between two groups, and those between **Way in** and **Shared parts**, have no line.

## Limits

- In **All** and **Services**, one line stands for all links between two groups. No line shows a single link.
- You cannot make a template, move a card, or choose other colors. You can save the picture, but no diagram that you can edit.
- While names are hidden, the views have numbers in place of their names.
- With 300 records, the cards of the level **Services** are too small to read on a slide. Choose a view with fewer records, or **Detail**.
- The page was tried in Chromium only.

## Logos and typefaces

The logos are from [Simple Icons](https://simpleicons.org), as [What each license covers](../../docs/licenses.md) says. The names and logos belong to their owners. A product without a logo gets a letter or a drawn device. The plugin loads nothing from other sites.

A saved SVG holds the typefaces Niphra Sans and Niphra Mono of Pi Roam, under the SIL Open Font License 1.1, when the browser can read them. If the browser cannot read them, the text appears in another typeface.
