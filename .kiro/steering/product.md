---
inclusion: always
---

# Product

## Project
Spectral Evidence. Kiroween 2026, Costume Contest category.

Tagline: "No spectral evidence. Only what the pod left behind."

## Problem
When a Kubernetes pod dies, the evidence of why is scattered and short-lived.
- Events expire.
- Previous logs are overwritten by fast restarts.
- Deleted pods vanish.

Existing tools capture evidence (lastwords, K8s Necromancer, Podmortem). Our difference is an investigator that cannot claim anything the captured evidence does not support.

## Users
SREs and platform engineers investigating pod failures.

## Core flow
1. Collector captures an incident bundle.
2. Deterministic classifier produces findings.
3. LLM investigator makes claims that must cite evidence.
4. Ouija-board UI presents the result.

## Signature feature: Evidence Challenge
- The user removes an evidence item and asks again.
- The answer becomes less certain, or the board answers "THE SPIRITS ARE SILENT".
- Protect this feature in every design decision.

## UX rule
Be spooky, but make the next action obvious. Never trade clarity for theme.
