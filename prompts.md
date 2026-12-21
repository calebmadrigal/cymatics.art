# Prompts used in building this app.

## Prompt 1 (executed with ChatGPT Sol 6.1 High)

Built a new Single-File Web App in the directory, /Users/caleb/Repos/cymatics.art, called Cymatics.Art. Model it on FuzzyGraph (/Users/caleb/Repos/fuzzygraph). Use the same type of build pipeline, directory setup, and visual style. The goal of this app is to be a Digital Cymatics system. Also keep the coding style like FuzzyGraph.

The goal of this is to build something like a more advanced version of the Digital Cymatics Equation Generator in FuzzyGraph, with a major addition: boundaries. The Boundary defined in the Boundary section of the side bar should result in the visualization of the wave interference equation. The idea is that this should work like in the Digital Cymatics Equation Generator in FuzzyGraph, but the patterns should be mirrored/reflected by the boundaries when they are encountered. But the reflected values should also interfere (using the combine operator method).

The top bar should remain similar. Instead of the "Fuzzy Graph" title, make it "Cymatics.art". Keep the Downlaod button, Share button, Save button, Open button, and Help button, along with their functionality. Assume that the main url will be "cymatics.app".

Keep the Basic/Advanced slider. When in Advanced mode, the Resonators section controls (with the exception of the "Combine operator" (which should remain in place) should be replace with a list of items  with the buttons below "Add", "Edit"", and "Remove". When "Add" is clicked, a modal input (like in FuzzyGraph) should come up which allows the user to add a new resonator with the normal resonator controls, and additional x and y inputs.

Resonators should be stored in a "resonators_list", which is a list of JSON objects. The JSON object should be how the resonators are stored. It should be a list of json objects in this form: {"x": 1.2, "y": 1.2, "amplitude": 7.5, "frequency": 2.5, "phase_multiplier": 0, "phase_offset": 1.571,  "waveform": "sinc"}.

The content of the left sidebar should include the following sections and controls...

Section: Resonators (this section should work like the Digital Cymatics Equation Generator in FuzzyGraph)
- Visual representation of the position of resonator (this is like the visual representation in the Digital Cymatics Equation Generator), but it should also show the boundary (configured in the Boundary section)
- Number of resonators
- Distance from Center
- Amplitude
- Frequency
- Phase Multiplier (1 by default)
- Combine operator (can be "+", "-", "*", or "/").
- Waveform (options should be sinc, sine, square, sawtooth, triangle)

Section: Boundary
- Should be a dropdown with the following values: None, Circle, Binary Split, Triangle, Square, Pentagon, Hexagon, Septagon, Octongon, 9-sides, 10-sides, 11-sides, 12-sides, Custom
    * if Custom selected, user can enter number of sides, an input that takes an interger input should appear below the dropdown where a user can enter the number of sides of the boundary.
    * if None is selected, no boundary is enforced.
- Radius - this should be a floating point numeric input that represents how big the boundary is.

Section: Phase

- Fixed | Animated radio button. If Animated, then the Steps and Speed field below should appear. If fixed, then a Phase text input should appear below. Phase values should be between 0 and 2pi.
- Steps
    * This represents the number of values that phase should be set to. Should be space equally between 0 and 2pi.
- Speed
    * This represents how quickly the phase should move between values.
- Phase
    * A fixed phase that should apply to all resonators. Phase for each value should be calculated by multiplying the current phase value by the phase_multiplier (plus the phase_offset value).

Section: View Controls
- Fuzzy Level (should work like FuzzyGraph)
- Min Override (like in FuzzyGraph)
- Max Override (like in FuzzyGraph)
- Rotation (like in FuzzyGraph)

Section: Color Map
- Color map dropdown (like in FuzzyGraph)
- Reverse Color slider (like in FuzzyGraph)
- Invert Color slider (like in FuzzyGraph)
- Color Start
- Color Cycles
- Hue Shift
- Saturation
- Luminosity

* The "≈ Built by Caleb Madrigal ≈" text at the bottom of the sidebar should be in this new sidebar.

In the main view area, there should be a similar +, -, home, and goto buttons. Also keep the drag to reposition functionality intact. GLSL should be used as in fuzzygraph for rendering the canvas.


## Prompt 2 (executed with ChatGPT Sol 6.1 High)

Add a Rotation field in the Resonators section (which rotates the resonators), add a Rotation field in the Boundary section (which rotates the boundary), and add a Play/Pause button as a new button over the main view area. Make it play by default. If playing, a pause icon should be visible, and if paused, a play icon should appear. Play sets the Phase value to Animated, and Pause sets it to Fixed. Also change the "Color Map" section to be instead called "Color", and add a Background Color field that sets the background color for what is behind the boundary.


## Prompt 3 (executed with ChatGPT Sol 6.1 High)

Set the defaults to the following: 6 resonators, distance from center = 2, amplitude = 1, frequency = 3, phase multiplier = -1, rotation (for resonators) = 90, for boundary, set shape to hexagon, radius to 4, and rotation to 90 degrees. For Phase, set to 30 steps, speed = 30.


## Prompt 4 (executed with ChatGPT Sol 6.1 High)

Change default boundary to "Binary split"


## Prompt 5 (executed with ChatGPT Sol 6.1 High)

Make the following changes: Add some left padding to the "Cymatics.art" title, and make the title have more of a fuzzy halo glow. In the save dialog, add more padding between the text "Filename" and the file text box. Change the base URL from "cymatics.app" to "cymatics.art". Make the default settings be: number of resonators=2, distance from center = 1.5, frequency = 2, rotation (for resonators) = 90, boundary shape = Binary split, radius = 5, rotation (for boundary) = 90, and color map = gnuplot2, make the min overide = 0, and make the max override default to whatever the highest value is for the full phase cycle (which should update when settings are changed that would change the max value). Also change the Help dialog as follows: change the top intro text to be "A digital cymatics playground inspired by FuzzyGraph [and make this a link]. Arrange resonators, choose a reflecting boundary, and explore their interference. Technically, this is not really cymatics, but rather a way of playing with wave intererence patterns with boundaries similar to cymatics." Also remove the "GLSL / WebGL 2" text at the bottom of the help section. Also, for the save dialog, if the entire boundary is within view, Add a Checkmark to "Crop to boundary", which should save only the boundary. If this is selected, ensure that the width and height values keep the same aspect ratio of the boundary. Also, add a shape option called Rectangle right below Square. If Rectangle is selected, add a Width and Height input boxes (floats) for the rectangle width and height. Make links use the text color: #df33e0.  Make "Caleb Madrigal" (after Built by) in the Help section be a link.


## Prompt 6 (executed with ChatGPT Sol 6.1 High)

Remove the "Full phase cycle maximum" logic and instead set the default max override to 1. But when settings that might affect the max override change, remove the max override. Keep the min override set to 0 by default and don't turn it off.


## Prompt 7 (executed with ChatGPT Sol 6.1 High)

In mobile mode, make it where the sidebar goes down instead of to the left, and make the hide sidebar be a downward pointing arrow when it is visible, and an up arrow when hidden (like fuzzygraph).


## Prompt 8 (executed with ChatGPT Sol 6.1 High)

Use images/favicon.png as the new favicon, and create the right sizes and update all favicon images to use this image as the basis. Also add a link to the "Cymatics.art" title text (but don't change title color). Also, there is a bug where, on modals, when selecting text in a text box, if the mouse goes off the modal, the modal prematurely closes; fix that.


## Prompt 9 (executed with ChatGPT Sol 6.1 High)

Fix bug where, in mobile mode, the resonator display aspect ratio looks off (so that a square boundary looks rectangular).


## Prompt 10 (executed with ChatGPT Sol 6.1 High)

Add the video download functionality we discussed, with controls for resolution, FPS, and number of phase cycles. Use MP4 when supported and WebM as a fallback. Make sure to not add a second "Save" button - but add the video option to the existing save modal.


## Prompt 11 (executed with ChatGPT Sol 6.1 High)

There is a small problem with the video save functionality - the loop is not quite seamless. Make sure that logic to save a full phase is indeed doing a complete cycle with equal steps between.


## Prompt 12 (executed with ChatGPT Sol 6.1 High)

Bump version to 1.1.0. Also add logic so that, when the download app button is pressed, the filename has a _1.1.0 suffix (which should change based on version number).


## Prompt 13 (executed with ChatGPT Sol 6.1 High)

Change the default setttings to 0 rotation for resonators or boundary, and set boundary settings to Binary Split, radius = 8, and set fuzzy level to 22. Also change the logic to not automatically turn off the max override. Bump to version 1.1.1


## Prompt 14 (executed with ChatGPT Sol 6.1 High)

Under the crop to boundary save option, add a margin option that defaults to 0, and is the number of pixels of margin around the boundary shape to use for the video. Also, for the rectangle boundary, move the width and height text inputs above the rotation text input. Bump to version 1.1.2.


## Prompt 15 (executed with ChatGPT Sol 6.1 High)

Add the margin field in the Save dialog to also work with image saving.


## Prompt 16 (executed with ChatGPT Sol 6.1 High)

Add a Maximum reflections field in the Boundary section, defaulting to 2. Allow 0–8 for polygons and higher counts for Binary Split, with a total path budget. Bump to version 1.1.3.


## Prompt 17 (executed with ChatGPT Sol 6.1 High)

Add a full screen mode. Make it where the full screen button is below all the other buttons in the main view (below the goto button). Escape should exit full screen mode, and the side panel and top navigation bar should be hidden in full screen mode.


## Prompt 18 (executed with ChatGPT Sol 6.1 High)

Fix bug on the full screen icon button - on initial page load, both the full screen and collapse icons are visible (but it works only showing the one icon when in full screen mode and when again collapsed). Bump to version 1.1.4.


## Prompt 19 (executed with ChatGPT Sol 6.1 High)

Rename the Resonators section to Wave Sources. Remove the Phase section and move the Phase controls into the Wave Sources section - just above the Number of resonators (Resonator list in Advanced mode). Add additional spacing in the Help modal between "Built by Caleb Madrigal" and the "Resonators" section (which should be renamed to Wave Sources). Bump to version 1.1.5.


## Prompt 20 (executed with ChatGPT Sol 6.1 High)

Actually, Add back the Phase section, but move it right above the Wave Sources section.


## Prompt 21 (executed with ChatGPT Sol 6.1 High)

Change the storage and url param from resonators_list to waves_list, and change the language to replace "resonators" with "wave sources" in the Help documentation. Also change the intro section in the Help modal to say the following...

Cymatics.art (link to self) is a wave interference pattern generator. It my (link "my" to https://gods.art) way of sharing many of the techniques I've learned over years of playing and experimenting for playing with wave interference patterns to make math art. Technically, this is doesn't work quite like cymatics, but it is similar in look and feel, and is similarly wave-based.

Note that this is a fully self-contained [Single-File Web App](https://gods.art/articles/single_file_web_apps), meaning the entire app is a single HTML file which can be downloaded and run offline.

Help (make this an h2). -- note that below this should be the "Wave Sources" section. Bump to version 2.0.0.



# Start of the particle version (started on: 2026-11-28)

Note that I started the particle version as a separate app, and later merged into a single app.


## Prompt 22 (executed on ChatGPT Sol 6.1 on 2026-11-28)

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


## Prompt 23 (executed on ChatGPT Sol 6.1 on 2026-11-28)

Make the following changes to the cymatics.art/particle app:
* Add the Basic/Advanced slider to allow defining wave sources as in the normal cymatics.art (and keep the list for Advanced mode).
* Up the max grid side to 1024x1024.
* Also add an option to pause the wave sources (but the cellular automata will continue).
* Remove the Binary Split option from the Boundary shape drop down.
* In the save menu, add a starting frame option (which defaults to 1).


## Prompt 24 (executed on ChatGPT Sol 6.1 on 2026-11-29)

Add Pentagram and Hexagram as boundary shapes. Remove the upper bound on grid size.


## Prompt 25 (executed on ChatGPT Sol 6.1 on 2026-11-29)

Add a hexagonal grid/cell setting. In the UI, this should Create a slider called Cell Shape that can be either square (default) or hexagon. If hexagonal, then instead of having a kernel width and height, it should instead have a radius, which is the number of hexagons in the kernel, where 1 is a radius of one (which results in 7 hexagons in the kernel - the center one and its neighbors). The custom kernel editor should be replaced with a button that opens a modal to enter the kernel values (both for square and hexagon mode). Make sure to arrange the kernel input fields in a hexagonal grid for the kernel definition.


## Prompt 26 (executed on ChatGPT Sol 6.1 on 2026-11-30)

* Combine the continuous and particle versions into the main cymatics.art app. Add a Continuous/Particles toggle, share the common UI and code, and preserve each mode's controls and features. Keep it a Single-File Web App. The Continuous/Particle Slider should be where the Basic/Advanced mode slider currently is. And instead of having Basic and Advanced mode, modify the wave sources section so the list always shows, and the Add button opens the modal. In the add modal, there should be 3 options: Add Single Source, Add Circle of Source, Add Line of Sources. Add Single Source will be like the current add wave source modal. Add circle will work like the current resonator logic in basic mode. Add line of sources will allow the user to add a defined line of sources, and will allow a number of sources, starting point (x, y), and ending point (x, y). Note that this will remove the need for the separate /particles folder, so that can be removed. Bump to version 3.0.0.



## Prompt 27 (executed on ChatGPT Sol 6.1 on 2026-11-30)

Make it where, in continuous mode, the last wave source can be removed (as this makes it easier to then add a new circle or line of wave sources). Also add an ellipse boundary shape for both modes. Bump to version 3.0.1.


## Prompt 28 (executed on ChatGPT Sol 6.1 on 2026-11-30)

Implement the Find seamless loop feature in the particle video save options as proposed, with progress, cancellation, a preview, and a Use loop button that fills Starting frame and Frames. Add an antialiased/smooth border (default to black) around all boundary shapes. Also add a Boundary Border color to the bottom of the Color section. Bump to version 3.0.2.


## Prompt 29 (executed on ChatGPT Sol 6.1 on 2026-11-30)

Add a Boundary Border Width field below Boundary Border Color for both modes. Default to 2 pixels, and allow 0 to hide the border. Move border color and border width fields to the bottom of the border section. Bump to version 3.0.3.


## Prompt 30 (executed on ChatGPT Sol 6.1 on 2026-11-30)

Add the bottom of the boundaries section, create a button that says Walls. When pressed, it opens a Walls modal that allows users to draw individual points free hand, or add points or lines by specifying their coordinates. These walls should be rendered on the visual boundary preview (both in the modal and on the main sidebar). These walls should act the same as the boundary walls. The difference is these can be inside the boundary. This should only be for particle mode. Ask if you have any clarifying questions. Bump to version 3.1.0.


## Prompt 31 (executed on ChatGPT Sol 6.1 on 2026-12-01)

Add logic to the save dialog to save an HTML file (which saves the current configuration into the HTML file (as the current download functionality does). Bump to version 3.1.1.


## Prompt 32 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Add a feature to the particle version of cymatics.art which allows freehand drawing of wave sources (a new option under arrangement).


## Prompt 33 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Add freehand drawing to continuous mode also. Bump to version 3.2.0


## Prompt 34 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Move the Continuous/Particle switch to the top nav bar (to the right of the download app button). And bring back the Basic/Advanced slider on the left nav bar. Under Continuous mode, Basic mode should hide the Combine operator, the Max reflections, Color start, Color cycles, and Hue, Saturation, and Luminosity controls. In particle mode, Basic mode should hide Phase steps, Source radius (cells), the entire Starting Arrangement section, the entire Cell rules section, and the Color start, color cycles, Hue shift, Saturation, Luminosity sliders. Bump to version 3.3.0.

## Prompt 35 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Implement the wave source pulsing for for particle mode only, the control should be right below the wave source playing slider. If enabled, it shows 2 inputs: On for and off for fields, each of which is specified in terms of number of steps. If enabled, default to (number of steps per second) on (default 30), and twice that number off (60 by default). Keep the wave sources playing on/off slider. Don't bother visually showing the wave sources playing slider on and off for the wave source pulsing, that way users can totally turn off easily using that slider.

Also change the top Continuous/Particle slider to make Particle be on the left, and make it on by default instead of Continuous. Also change the default boundary is a hexagon (rotated 90 degrees) with a radius of 8. And for the wave sources, are a circle of 6 wave sources (rotated by 90 degrees), each with a frequency and amplitude of 1, and make one wave source in the middle with an amplitude of 3 and a frequency of 0.5. Make it where the wave source pulsing defaults to on.

Also set Boundary size x to 512 and y to 512.

Bump to version 3.4.0.


## Prompt 36 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Change the default smoothing to 75, and make the default boundary hexagon of radius 9, and make it where the 6 initial circle of 6 wave sources is a distance of 3 (instead of 1.5) from the center. Also add a Wave Sources: On/Off text indicator right above the Steps text in the bottom right of the main view area.


## Prompt 37 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Remove the Next Step button (below the play/pause button) from the main display area controls.


## Prompt 38 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Change the logic so that the top-level download app button no longer stores the current configuration in it (to save on the file size). Bump to version 3.4.1.


## Prompt 39 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Make it where in save video, if "Crop to boundary" is defined, and the user changes the video settings, the aspect ratio set by the crop to boundary logic doesn't force the values to stay in that aspect ratio. Move the Crop to boundary section below the Width and Height, and make it a button instead of a checkmark. But also make it where. Also add a zoom field (which shows the current zoom). This will allow the user to zoom increase or reduce the zoom at will. Bump to version 3.4.2.


## Prompt 40 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Make it where, for the share link in particle mode, it makes it where it is playing by default when the link is opened (if it was in play mode when shared).


## Prompt 41 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Change the save HTML file logic to fast forward (as is done in share) instead of storing each value, in order to reduce file size. Bump to version 3.4.3.


## Prompt 42 (executed on ChatGPT Sol 6.1 on 2026-12-02)

Make the tool tip be immediate when mousing over the Download button, and make the text say "Download full cymatics.art app (a single HTML file)." Also add a little more spacing between the download button and the Particle/Continuous Selector.


## Prompt 43 (executed on ChatGPT Sol 6.1 on 2026-12-03)

Change the default speed to 60, and the wave source rotation to 0. Also fix the bug where on mobile, the list items (for the wave sources) are far too tall. Bump to version 3.4.4.


## Prompt 44 (executed on ChatGPT Sol 6.1 on 2026-12-03)

For the particle version, Centralize wave sources, boundaries, and starting arrangement into a new section called Scene. Make it where the concept of boundaries and walls is unified, and the shapes used as outer boundaries (like hexagon, pentagram, etc) can also be added as internal walls. Make it where the buttons below are the scene thumbnail in the side bar for Edit Scene. This opens the Scene modal (which is similar to the current Walls model. In it, there is a Wave Sources, Boundaries/Walls, and Starting Arrangement (if in advanced mode). For Wave Sources, Boundaries/Walls, and Starting Arrangement, the following things can be added: points, lines, freehand, and the currently supported boundaries (hexagon, pentagram, etc). Also add heart to this list. Move the rotation from the sidebar into the Scene modal. Keep Speed, Phase steps, Wave source playing, pulse wave sources, and on/off where they currently are. Make a change such that in basic mode, a speed slider is shown instead of an input, and phase steps is also hidden, but in Advanced mode, both fields show up as they currently are. Bump to version 3.5.0.


## Prompt 45 (executed on ChatGPT Sol 6.1 on 2026-12-03)

Remove the text from the sidebar: "Pulsing gates source force while phase and existing waves continue. Changing pulse settings restarts at Step 0.  Wave sources playing is the master switch: turn it off to pause source force and phase while existing waves continue."

Add a value text to the right of the x and y position in the upper left of the main display area which shows the current value of the cell selected (or in continuous mode, the point).

Make it where, in the scene editor modal, if a value is changed and Apply is clicked, Update selected is automatically executed.

Change the speed and phase steps to both always show sliders, but make it where, if the numeric value is clicked, that causes a small text area to appear where the exact value can be entered. Also make this change to the Smoothing slider and the Fuzzy level slider in continuous mode.

Make it where, if there are no boundaries defined, no reflection from the square happen. Also make it so the implicit simulation boundary expands and contracts to match the rectangle of the main view area. Remove the text "Without an enclosure, the grid edges are damped."


## Prompt 46 (executed on ChatGPT Sol 6.1 on 2026-12-03)

Change the background color field so that the box showing the color is on the same line as the "Background color" text, and is the same size as the Reverse color and invert color sliders. In the scene / wave editor, change the text field "Phase offset (radians)" to "Phase offset (rad)". Also, the borders now show the border color on the inside and outside of the border, rather than all the way through - make it where the border color colors the interior of the border as well as the edges.


## Prompt 47 (executed on ChatGPT Sol 6.1 on 2026-12-03)

Move the Cell Rules below the View Controls section (in Advanced particle mode). And hide phase steps in basic mode.


## Prompt 48 (executed on ChatGPT Sol 6.1 on 2026-12-03)

Analyze /Users/caleb/Repos/caleb-code-art/hex_kernel/hex_func27l.py, and figure out if this kernel's behavior can be implemented using current cymatics.art logic (setting a custom kernel and initial arrangement). If not, propose new feature(s) which would allow it.


## Prompt 49 (executed on ChatGPT Sol 6.1 on 2026-12-04)

I would rather have more flexible rules which could allow for other interesting cellular automata (rather than just focusing on getting this kernel implemented) - but I still want a design that can implement this kernel.. I think having the Update model: Wave / Direct cellular feature, for example, makes sense. Maybe also the reset above threshold (though I suspect that visually, that might already be workable with max override). Propose a new set of changes with these goals in mind.


## Prompt 50 (executed on ChatGPT Sol 6.1 on 2026-12-04)

Implement the proposed cellular rule system with Wave/Direct modes, configurable responses and value handling, and fixed-value boundaries. Keep Direct mode’s grid fixed, and add presets for Game of Life and hex_func27l.py. Add these changes to the Cell Rules section (so they should only be visible in Advanced mode).


## Prompt 51 (executed on ChatGPT Sol 6.1 on 2026-12-06)

In the scene editor in particle mode, add a toggle to view cells. If enabled, it shows the cells (square or hexagon), and if view cells is enabled, clicks do starting values centered on those cells rather than exact x,y coordinates.


## Prompt 52 (executed on ChatGPT Sol 6.1 on 2026-12-06)

I want to simplify the UI while keeping all the current functionality. I want to probably put most of the Cell Rules section into a modal. I also want to make the Scene editor functionality clearer - it can be confusing to have the Wave Sources, Boundaries/Walls, and Starting Arrangement. I also think we can probably remove the boundaries word and call it Walls. Also, can the outer boundary concept be removed? A few ideas to consider for simplifying - make it where there are buttons below the Scene in the side bar that say Wave Sources, Walls, and Starting Values (for what is currently called Starting Arrangement). I think it makes sense to allow users to switch between what is being edited in the modal, but I think a different control (like tabs or something else) would be clearer. Propose change but do not implement anything yet.

Make those changes.


## Prompt 53 (executed on ChatGPT Sol 6.1 on 2026-12-06)

Make the Wave Sources, Walls, and Starting Values buttons more clearly buttons - right now they just look like words. Also change the default settings to make the default have 1 Wave Source at the origin (amplitude 1, frequency 1), and make the walls be a rectangle 20 wide and 12.36 tall. Bump to version 3.6.0


## Prompt 54 (executed on ChatGPT Sol 6.1 on 2026-12-06)

Remove the Select tool from the Scene editor for Wave Sources, Walls, and Starting Values. Move the Pan button closer to the + and - buttons. For the wave sources tab, make point the far-left and default selected option. For Walls, make Shape the far left and default selected. For Starting Values, make point be the default and far-left option.


## Prompt 55 (executed on ChatGPT Sol 6.1 on 2026-12-06)

Move the speed slider to Scene section (below Wave Sources, Walls, and Starting Values buttons).


## Prompt 56 (executed on ChatGPT Sol 6.2 on 2026-12-13)

Add necessary additions to make Cymatics.art a Progressive Web App. Bump to version 3.7.0.


## Prompt 57 (executed on ChatGPT Sol 6.1 on 2026-12-18)

I want to add the same style short share links to cymatics.art (/Users/caleb/Repos/cymatics.art) as fuzzygraph.com now has. This involves setting up a new d1, and a new worker. Make these changes (based on the fuzzygraph changes - /Users/caleb/Repos/fuzzygraph). Share links should be in the form https://cymatics.art/s/share_id. Bump to version 3.8.0.


## Prompt 58 (executed on ChatGPT Sol 6.1 on 2026-12-21)

Add text input capabilities to the other sliders in cymatics.art (such as Color start, hue shift, saturation, and luminosity) like the fuzzy level has. Bump to v3.8.2.


TODO:
* Examples page
    - Hexagon with single source at 10% duty cycle


