# Security

Found a way to make the page send data somewhere, run someone else's code, or read files it shouldn't? Please report it privately: on GitHub, open the **Security** tab and choose **Report a vulnerability**. If that button is missing, open an issue that says only that you found a security problem, without the details.

Never attach your own Garmin files to an issue or report. They hold health data, and issues are public. A made-up file that shows the problem is enough.

## What to expect of the page

- Files are read in the browser. The page can only contact its own address, and the only thing it sends there is the word `visits` or `recaps`.
- The counter can be faked by a script. That is known and accepted, because preventing it would mean storing something about visitors.
