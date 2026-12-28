# The robot request form

Text for the Google Form teams fill in to get their robot into BossingYourBot. Copy each part into the form. The promises in it
(30 days, who sees the CAD) are what the labelling tool and we have to keep.

The live form: <https://docs.google.com/forms/d/e/1FAIpQLSfWrxjhaDLEODdjJ6Bbrwezm_HoSPl906-cLCGZR7yW_IxtYw/viewform>

## Settings

- Settings, Responses: collect email addresses, **Responder input** (no Google account needed), and send responders a copy.
- Responses: turn on email notifications for new responses, and link a Sheet. The Sheet is the to-do list: add the columns `Ticket`, `Status`,
  `Zip sent on` and `CAD deleted on`.
- Number the tickets by row: the first request is `BYB-0001`.

## Title and description

**Get your robot into BossingYourBot**

> Send us a link to your robot's CAD and we will turn it into a robot you can drive in BossingYourBot. You get a zip file by email. Import it in the app, and your own robot is on the BIOBUZZ field.
>
> We are BossBotix, FTC team 33829. We do this by hand, for free, and aim to send your zip within a week. If something in your CAD is unclear, we will email you first.
>
> Your CAD stays private. Only BossBotix members see it, we never share or post it, and we delete it 30 days after we send your zip.
>
> Questions: bossbotix@dbis.in

## Questions

| # | Question | Type | Required | Help text |
| --- | --- | --- | --- | --- |
| 1 | Email | (the form's own email box) | Yes | Any email you or your team reads. We send your zip and our questions here. |
| 2 | FTC team number | Short answer, number | Yes | |
| 3 | Team name | Short answer | Yes | |
| 4 | Link to your robot's CAD | Short answer, URL | Yes | An Onshape link, or a STEP file (.step) on Google Drive. Onshape: Share, then turn on link sharing and allow export. Drive: Share, then Anyone with the link. Please send the whole robot as one assembly. |
| 5 | What should we call your robot in the app? | Short answer | Yes | |
| 6 | Which side is the front? | Short answer | Yes | For example: the side with the intake. |
| 7 | Drivetrain | Multiple choice: Mecanum / Tank (4 or 6 wheels) / Omni wheels, straight / X-drive / Swerve / SWYFT Drive / Other | Yes | |
| 8 | Drive motors and gearing | Paragraph | Yes | Model and any gears after the motor. For example: 4 x goBILDA 5203 312 RPM, straight to the wheels. |
| 9 | Drive wheel diameter in mm | Short answer, number | Yes | |
| 10 | Weight with the battery, in kg | Short answer, number | No | Built: a bathroom scale is fine, weigh yourself with and without the robot. Not built yet: give the weight your CAD shows, or leave this empty and we will estimate it. |
| 11 | Everything else that moves | Paragraph | Yes | One line each: what it is, its motor or servo, the gearing, and how far it moves. For example: Lift, 2 x goBILDA 5203 435 RPM, 38 mm pulley, goes up 60 cm. Write "none" if the robot only drives. |
| 12 | Names and directions from your code | Paragraph | No | The hardware names in your configuration, and which motors your code sets to REVERSE. |
| 13 | How fast does it really drive? | Short answer | No | Only if it is built. Time it over 2 tiles (1.2 m) at full power. It lets us check our numbers. |
| 14 | Which balls does it hold when a match starts? | Short answer | No | How many POLLEN, and where they sit. |
| 15 | A video of the robot working | Short answer, URL | No | Only if it is built. The best way for us to get the lifts and arms right. |
| 16 | Phone number | Short answer | No | Only if you would rather we call than email. |
| 17 | We may use this CAD | Checkbox: "This is our team's robot, and we agree that BossBotix opens its CAD to make our zip." | Yes | |

## Confirmation message

> Thanks, we have your robot. We aim to send your zip within a week, and we will email you if we have a question. You can write to bossbotix@dbis.in at any time; put your team number in the subject.

## Email with the zip

> Subject: Your robot for BossingYourBot (BYB-0000)
>
> Hi TEAM,
>
> Your robot is attached. Do not unzip it. In BossingYourBot, press Drive, then the big plus, and pick the file. If the app says it cannot read the robot, update the app first.
>
> Click any control on the left to change its button or key.
>
> If something moves the wrong way or feels too fast or too slow, reply to this email and we will send you a corrected zip. Importing it replaces the old one.
>
> We will delete your CAD 30 days from today.
>
> BossBotix, FTC 33829
