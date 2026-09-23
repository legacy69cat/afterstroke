# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Stack

Flutter/Dart for a shared Android and iOS application, including Android tablets and iPad.

## Users

Primary users are people recovering after stroke who need a calm, low-effort way to follow a home rehabilitation routine. Relatives and clinicians are future audiences, but are not part of the first mobile slice.

## Product Purpose

RehabBridge helps a person complete simple, repeatable rehabilitation activities at home and keep an understandable record of how the session felt.

## Positioning

The application treats accessibility as the primary interaction model: one-handed use, large controls, high contrast, and short, voice-ready instructions are built into the core flow rather than added as a separate accessibility mode.

## Operating Context

The person may use a phone while resting or a tablet in a seated exercise session. Connectivity is not assumed for the first mobile slice. The existing desktop product remains a separate local application; the mobile app must not access its loopback API.

## Capabilities and Constraints

- First mobile slice: onboarding, today's routine, exercise session, self-reported repetitions and wellbeing.
- Phone and tablet layouts adapt by available width, including narrow split-screen tablet windows.
- Medical assessment, exercise correctness feedback, camera analysis, remote access, and cloud synchronization are not part of this slice.
- The shared contract uses `movement | speech` exercise types and self-reported values; analysis remains unavailable.

## Evidence on Hand

- Requirements: Google document “Софт для реабилитации после инсульта”.
- Existing desktop and API boundary: `README.md`, `docs/DESKTOP_STATUS.md`, and `shared/CONTRACT.md`.
- No mobile visual assets, clinical validation, or cloud API are available yet.

## Product Principles

1. Make the next safe action obvious.
2. Preserve user control and describe data plainly.
3. Adapt structure to available space instead of enlarging phone screens.
4. Never present self-reported values as medical measurements.

## Accessibility & Inclusion

Large, high-contrast touch targets; readable Russian copy; support for increased system text size; one-handed operation; and layouts suitable for phone and tablet use are required.
