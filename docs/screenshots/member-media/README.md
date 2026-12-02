Screenshots use the actual before/after member components, React and the project Tailwind stylesheet in a local fixture. Members and avatar artwork are fictional. Next Image is represented by an ordinary lazy-loaded image. No production data was copied into this fixture.

The production Chrome audit recorded 30 profile-image requests and 1,364,253 image bytes for the gallery navigation. Fifteen hidden alternate images accounted for 663,985 bytes. This is the opportunity identified in production, not a measured post-deployment saving.

The controlled Chrome comparison used eight cards at 390 px: the original component mounted 16 images (8 hidden alternates); the revised component mounted 8 images and no alternates. Tapping the first card added exactly one alternate, which loaded and displayed correctly. At 320 px the page had no horizontal overflow. Also verified the deferred crop dialog could open and submit a 512×512 JPEG through the original file input.

- [Before, 390 px](members-before-390.jpg)
- [After, 320 px](members-after-320.jpg)
- [After, 390 px](members-after-390.jpg)
- [After, 768 px](members-after-768.jpg)
- [First flipped card, 390 px](members-flipped-390.jpg)
- [Deferred crop editor, 390 px](crop-lazy-390.jpg)

Automated component-handler tests cover image-loading transitions, failed-image retry, rapid toggling, empty member groups and non-mutating alphabetical sorting. These checks are separate from physical-device and production performance measurements.
