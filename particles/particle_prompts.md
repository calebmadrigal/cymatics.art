# cymatics.art/particles

These are the prompts used to make the particle version of the cymatics.art app.

Date started: 2026-11-28


## Prompt 1 (executed on ChatGPT Sol 6.1 on 2026-11-28)

Create a new app in /Users/caleb/Repos/cymatics.art/particles based on /Users/caleb/Repos/cymatics.art. Keep the same title, UI, side bar (with the below modications), main display area and buttons, save modal, etc. This app will work similarly to cymatics.app, but instead of using continuous wave equations, it will instead use particles (like cellular automata) and kernels as the core mechanism of visualization. Also add (in the bottom right corner of the main display area in place of the number of resonators and reflected paths), a Step: NUMBER display to display the current step. The save dialog should also have an input for how many fraems to save. This should build and operate the same way as cymatics.art as a Single-File Web App.

This app will have the same boundaries as those in cymatics.app, and will have the same kind of resonators. Instead of having the variety of wave types defined in cymatics.app, this app will only have a simple sine resonator that moves the individual point/cell up and down (but for the radial oscillator, to make the waves look more circular, perhaps the oscillation should affect more than the single particle if necessary). This reonator will act as a force applied to that particle. It won't overwrite the cell value, but will impart a force to it, which will interact with its current position/value of the particle/cell.

Note that the resonators will still use the phase multiplier and phase animation. But in this app, the play/pause functionality will not only pause the phase cycling, but the entire cellular automata behavior. There will be an additional section to the side bar to configure the kernel being used. By default, there will be a radial/circular kernel. For this initial configuration, let's stick with a square-based cellular grid (but we might expand to also have a hexagonal grid in the future). Create a set of pre-defined Cellular Rules (which we will use in this app to refer to kernels) that are drop-down in the Cellular Rule section. The wave/ripple/circular kernel/rule will be default. Make a good set of predefined kernels to select from, and make the buttom option be Custom. If Custom is selected, the grid showing the values will be shown. Make it where the shape of the kernel (3x3, 5x5, etc) is configurable.

No need for a Basic/Advanced slider for this app.

Rewrite the help section. Make the title Cymatics.art/Particles. Make the intro say: Cymatics.art/particles (self link) is a particle version of cymatics.art, that uses cellular automata to make wave patterns. Pure wave functions like sine can simulate time by cycling through the phase, but in order to more accurately model time, particles are needed. This is [my](https://gods.art) way of sharing many of the techniques I've developed over years of doing math art.

Note that this is a fully self-contained [Single-File Web App](https://gods.art/articles/single_file_web_apps), meaning the entire app is a Single HTML file which can be downloaded and run offline. Also note that this particle version of the app is separate from the [non-particle version](https://cymatics.art).



### Side bar changes:

#### Section: Wave Sources

This section will work the same as cymatics.app, but will remove the combine operator (instead using the Cellular Rule) and the Waveform dropdown.

Note that there will be no Phase section. But make it where there is an Speed input in the Resonator section which controls how quickly steps move from one to the next.


#### Section: Boundary

This section will remain the same as cymatics.app, except that instead of the Maximum reflections section, there will be Reflection power which will default to 100%, and can grow to any number (like 200%) and can go down to 0%.

This section should also have a Size field (X and Y) which represents the grid size. Make adjustments accordingly for non-rectangular boundaries.


#### Section: Starting arrangement

This will be a new section which will allow users to define the starting values of the grid. There will be a Default Starting Value (set to 0), and allow a list of set starting points (which differ from the default value). This section will look similar to the Resonstors list in Advanced mode in cymatics.art. The modal for this will have an x and y coordinate, and allow the starting value to be entered (can be positive or negative). There will also be the ability to create a set of starting points in something a circular boundary around the origin (each with the same value).



#### Section: Cell Rules

This will be the section where the Cell Rule configuration will be (see above).



#### Section: View Controls

Unlike cymatics.app, there will be no FuzzyLevel. But instead, add a smoothing value that works similarly to the FuzzyLevel to smooth values. The Min Override, Max Override, and Rotation will remain.


#### Section: Color

This will remain identical to the cymatics.app color section.


Feel free to ask any clarifying questions.


## Prompt 2 (executed on ChatGPT Sol 6.1 on 2026-11-28)

Make the following changes to the cymatics.art/particle app:
* Add the Basic/Advanced slider to allow defining wave sources as in the normal cymatics.art (and keep the list for Advanced mode).
* Up the max grid side to 1024x1024.
* Also add an option to pause the wave sources (but the cellular automata will continue).
* Remove the Binary Split option from the Boundary shape drop down.
* In the save menu, add a starting frame option (which defaults to 1).


## Prompt 3 (executed on ChatGPT Sol 6.1 on 2026-11-29)

Add Pentagram and Hexagram as boundary shapes. Remove the upper bound on grid size.


## Prompt 4 (executed on ChatGPT Sol 6.1 on 2026-11-29)

Add a hexagonal grid/cell setting. In the UI, this should Create a slider called Cell Shape that can be either square (default) or hexagon. If hexagonal, then instead of having a kernel width and height, it should instead have a radius, which is the number of hexagons in the kernel, where 1 is a radius of one (which results in 7 hexagons in the kernel - the center one and its neighbors). The custom kernel editor should be replaced with a button that opens a modal to enter the kernel values (both for square and hexagon mode). Make sure to arrange the kernel input fields in a hexagonal grid for the kernel definition.


TODO:
* Add ellipse as a boundary shape
* Modify wave sources logic so the list always shows, but so the user can Add Circle of Sources, which pops up a modal that lets users elect Number of Sources, distance from center, etc.
* In the save menu, add logic to find a seamless loop if one can be found, this would set the starting frame and number of frames.
* Add the ability to draw additional boundaries.
* Ability to draw by hand?

