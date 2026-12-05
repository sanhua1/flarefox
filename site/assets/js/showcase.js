/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * The active-panel switch and stack transforms are adapted from Zen Browser's
 * src/components/Features.astro at ef21825aad32d60aa6fa2b4215d734bc426881cd.
 */
(function () {
  "use strict";
  const FX = window.FX;

  FX.initShowcase = (players) => {
    const tablist = document.querySelector(".feature-tabs");
    const tabs = [...tablist.querySelectorAll("[role='tab']")];
    const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));
    const mobileDetail = document.querySelector(".feature-mobile-detail");
    const mobile = matchMedia("(max-width: 820px)");
    let active = 0;

    function updateDescription() {
      mobileDetail.textContent = tabs[active].querySelector(".feature-detail").textContent;
    }

    function revealActiveTab() {
      if (!mobile.matches) return;
      const bounds = tablist.getBoundingClientRect();
      const tab = tabs[active].getBoundingClientRect();
      const inset = 4;
      if (tab.right > bounds.right - inset) tablist.scrollLeft += tab.right - bounds.right + inset;
      else if (tab.left < bounds.left + inset) tablist.scrollLeft += tab.left - bounds.left - inset;
    }

    function changeToFeature(index) {
      if (active !== index) players.get(panels[active]).select(false);
      active = index;
      tabs.forEach((tab, i) => {
        const selected = i === index;
        tab.setAttribute("aria-selected", selected);
        tab.tabIndex = selected ? 0 : -1;

        const panel = panels[i];
        const offset = i - index;
        const yOffset = offset * 20;
        const zOffset = -100 - Math.abs(offset) * 50;
        const rotation = offset * 3;
        panel.toggleAttribute("data-active", selected);
        panel.toggleAttribute("inert", !selected);
        if (selected) panel.removeAttribute("aria-hidden");
        else panel.setAttribute("aria-hidden", "true");
        panel.tabIndex = selected ? 0 : -1;
        panel.style.setProperty("--stack-transform", selected
          ? "translate3d(0, 0, 0) scale(1)"
          : `translate3d(0, ${yOffset}px, ${zOffset}px) rotateX(${rotation}deg) scale(0.95)`);
        panel.style.zIndex = selected ? 10 : 1 - Math.abs(offset);
      });
      updateDescription();
      revealActiveTab();
      players.get(panels[index]).select(true);
    }

    function showOrientation() {
      tablist.setAttribute("aria-orientation", mobile.matches ? "horizontal" : "vertical");
      revealActiveTab();
    }

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => {
        changeToFeature(index);
        tab.focus({ preventScroll: true });
      });
      tab.addEventListener("keydown", (event) => {
        const next = mobile.matches ? "ArrowRight" : "ArrowDown";
        const previous = mobile.matches ? "ArrowLeft" : "ArrowUp";
        let target;
        switch (event.key) {
          case next: target = (index + 1) % tabs.length; break;
          case previous: target = (index + tabs.length - 1) % tabs.length; break;
          case "Home": target = 0; break;
          case "End": target = tabs.length - 1; break;
          default: return;
        }
        event.preventDefault();
        changeToFeature(target);
        tabs[target].focus({ preventScroll: true });
      });
    });
    mobile.addEventListener("change", showOrientation);
    FX.onLang(() => {
      updateDescription();
      revealActiveTab();
    });
    showOrientation();
    changeToFeature(0);

    return () => {
      const focused = document.activeElement;
      if (tablist.contains(focused) || panels[active].contains(focused)) return false;
      changeToFeature((active + 1) % tabs.length);
      return true;
    };
  };
})();
