/* Black Friday Deal Finder — client-side filtering only.
   No network requests: all data is in the pre-rendered page. */
(function () {
  "use strict";

  var grid = document.getElementById("deal-grid");
  var cards = Array.prototype.slice.call(grid.querySelectorAll(".deal-card"));
  var searchInput = document.getElementById("search");
  var storeFilter = document.getElementById("store-filter");
  var discountFilter = document.getElementById("discount-filter");
  var sortSelect = document.getElementById("sort-select");
  var resetBtn = document.getElementById("reset-btn");
  var resultCount = document.getElementById("result-count");
  var chips = Array.prototype.slice.call(
    document.querySelectorAll("#category-chips .chip")
  );

  var activeCategory = "";

  function norm(s) {
    return (s || "").toLowerCase();
  }

  function applyFilters() {
    var q = norm(searchInput.value.trim());
    var store = storeFilter.value;
    var minDiscount = parseFloat(discountFilter.value || "0");
    var shown = 0;

    cards.forEach(function (card) {
      var hay = norm(
        card.getAttribute("data-search") ||
          card.textContent
      );
      var okQ = !q || hay.indexOf(q) !== -1;
      var okCat =
        !activeCategory ||
        card.getAttribute("data-category") === activeCategory;
      var okStore = !store || card.getAttribute("data-store") === store;
      var okDisc =
        parseFloat(card.getAttribute("data-discount") || "0") >= minDiscount;

      var show = okQ && okCat && okStore && okDisc;
      card.classList.toggle("hidden", !show);
      if (show) shown += 1;
    });

    resultCount.textContent =
      shown === cards.length
        ? "Showing all " + cards.length + " deals."
        : "Showing " + shown + " of " + cards.length + " deals.";
  }

  function applySort() {
    var key = sortSelect.value;
    var visible = cards.filter(function (c) {
      return !c.classList.contains("hidden");
    });
    var hidden = cards.filter(function (c) {
      return c.classList.contains("hidden");
    });

    function num(card, attr) {
      return parseFloat(card.getAttribute(attr) || "0");
    }

    visible.sort(function (a, b) {
      if (key === "discount") return num(b, "data-discount") - num(a, "data-discount");
      if (key === "savings") return num(b, "data-savings") - num(a, "data-savings");
      if (key === "price-asc") return num(a, "data-price") - num(b, "data-price");
      if (key === "price-desc") return num(b, "data-price") - num(a, "data-price");
      return 0;
    });

    visible.forEach(function (c) { grid.appendChild(c); });
    hidden.forEach(function (c) { grid.appendChild(c); });
  }

  function refresh() {
    applyFilters();
    applySort();
  }

  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      var cat = chip.getAttribute("data-category") || "";
      activeCategory = activeCategory === cat ? "" : cat;
      chips.forEach(function (c) {
        c.setAttribute(
          "aria-pressed",
          c.getAttribute("data-category") === activeCategory ? "true" : "false"
        );
      });
      refresh();
    });
  });

  searchInput.addEventListener("input", refresh);
  storeFilter.addEventListener("change", refresh);
  discountFilter.addEventListener("change", refresh);
  sortSelect.addEventListener("change", refresh);

  resetBtn.addEventListener("click", function () {
    searchInput.value = "";
    storeFilter.value = "";
    discountFilter.value = "0";
    sortSelect.value = "discount";
    activeCategory = "";
    chips.forEach(function (c) { c.setAttribute("aria-pressed", "false"); });
    refresh();
  });

  /* Deep links: ?category=TVs&store=Best%20Buy&min=40&q=airpods&sort=savings */
  function initFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var cat = params.get("category") || "";
    var store = params.get("store") || "";
    var min = params.get("min") || "";
    var q = params.get("q") || "";
    var sort = params.get("sort") || "";

    if (cat) {
      var match = chips.filter(function (c) {
        return c.getAttribute("data-category") === cat;
      })[0];
      if (match) {
        activeCategory = cat;
        chips.forEach(function (c) {
          c.setAttribute(
            "aria-pressed",
            c.getAttribute("data-category") === cat ? "true" : "false"
          );
        });
      }
    }
    if (store) {
      var opt = Array.prototype.slice
        .call(storeFilter.options)
        .filter(function (o) { return o.value === store; })[0];
      if (opt) storeFilter.value = store;
    }
    if (min && ["20", "30", "40", "50"].indexOf(min) !== -1) {
      discountFilter.value = min;
    }
    if (q) searchInput.value = q;
    if (sort && ["discount", "savings", "price-asc", "price-desc"].indexOf(sort) !== -1) {
      sortSelect.value = sort;
    }
  }

  initFromUrl();
  refresh();
})();
