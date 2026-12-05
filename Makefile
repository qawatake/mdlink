.PHONY: test workflow

test:
	osascript -l JavaScript test.js .

# Package the workflow for a GitHub release.
workflow:
	rm -f mdlink.alfredworkflow
	zip -q mdlink.alfredworkflow info.plist icon.png *-*-*-*-*.png mdlink.js
