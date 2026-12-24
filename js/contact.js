/**
 * Contact page: thanks/error states, enquiry preselect, and submit UX.
 */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  var thanksEl = document.getElementById("form-thanks");
  var errorEl = document.getElementById("form-error");
  var formEl = document.getElementById("contact-form");
  var heroEl = document.querySelector(".contact-hero");
  var layoutEl = document.getElementById("contact-layout");
  var pageEl = document.querySelector(".contact-page");
  var enquiryEl = document.getElementById("contact-enquiry");
  var contactPrefEl = document.getElementById("contact-pref");
  var submitBtn = document.getElementById("contact-submit-btn");
  var submitText = submitBtn && submitBtn.querySelector(".cta__text");
  var submitSpinner = submitBtn && submitBtn.querySelector(".cta__spinner");
  var messageEl = document.getElementById("contact-message");
  var eyebrowEl = document.getElementById("contact-eyebrow");
  var titleEl = document.getElementById("contact-title");
  var introEl = document.getElementById("contact-intro");
  var nextListEl = document.getElementById("contact-next-list");
  var fitTitleEl = document.getElementById("contact-fit-title");
  var fitCopyEl = document.getElementById("contact-fit-copy");
  var backLinkEl = document.getElementById("contact-back-link");
  var tsEl = document.getElementById("contact-ts");
  var enquiry = params.get("enquiry");
  var contactPref = params.get("contact_pref");

  // Minimum submit-time signal for the Pages Function spam check.
  if (tsEl) {
    tsEl.value = String(Date.now());
  }

  var copy = {
    default: {
      eyebrow: "We deliver on your imagination",
      title: "Share your business idea",
      intro:
        "Tell us about your idea and why you're the right person to lead it. We partner with ambitious founders through equity-based venture building — zero upfront cost, end-to-end delivery.",
      next: [
        "We review your idea and assess partnership fit.",
        "If there is alignment, we will suggest a conversation to explore vision and feasibility.",
        "You will hear back as soon as we can, usually within a business day.",
      ],
      fitTitle: "A good fit",
      fitHtml:
        'Founders with deep domain knowledge, full-time commitment, and a strong business idea ready for end-to-end execution. <a href="founders.html">See who we partner with</a>.',
      backHref: "index.html",
      backLabel: "Back to home",
    },
    adm: {
      eyebrow: "AI & Automated Decision Compliance",
      title: "Book an ADM compliance audit scoping call",
      intro:
        "Tell us about the AI tools, agents or automated workflows you use on personal data. This is a fixed-scope technical engagement — we do not provide legal advice.",
      next: [
        "We review your outline and confirm whether the fixed-scope audit is a fit.",
        "If it is, we schedule a short scoping call to agree systems, access and timeline.",
        "You will hear back as soon as we can, usually within a business day.",
      ],
      fitTitle: "What to include",
      fitHtml:
        'A short list of AI tools and automated workflows, the teams that own them, and whether personal data is involved. <a href="adm-audit.html">Read about the audit</a>.',
      backHref: "adm-audit.html",
      backLabel: "Back to ADM audit",
    },
    nexus: {
      eyebrow: "Uthini Nexus",
      title: "Book a Nexus walkthrough",
      intro:
        "Tell us about the systems you want to connect and the leadership questions you need answered. We can arrange a walkthrough or discuss a pilot.",
      next: [
        "We review your outline and confirm whether a walkthrough or pilot discussion is the right next step.",
        "If it is, we suggest a short conversation focused on your systems and reporting needs.",
        "You will hear back as soon as we can, usually within a business day.",
      ],
      fitTitle: "What to include",
      fitHtml:
        'The systems you rely on today, the metrics leadership reviews, and whether AI tooling is in scope. <a href="nexus.html">Read about Nexus</a>.',
      backHref: "nexus.html",
      backLabel: "Back to Nexus",
    },
  };

  function selectIfValid(selectEl, value) {
    if (!selectEl || !value) return;
    for (var i = 0; i < selectEl.options.length; i += 1) {
      if (selectEl.options[i].value === value) {
        selectEl.value = value;
        return;
      }
    }
  }

  function setHidden(el, isHidden) {
    if (!el) return;
    el.hidden = isHidden;
    el.style.display = isHidden ? "none" : "";
  }

  function applyEnquiryCopy(value) {
    var mode = copy[value] ? value : "default";
    var data = copy[mode];

    if (eyebrowEl) eyebrowEl.textContent = data.eyebrow;
    if (titleEl) titleEl.textContent = data.title;
    if (introEl) introEl.textContent = data.intro;

    if (messageEl) {
      var placeholderAttr =
        mode === "adm"
          ? "data-placeholder-adm"
          : mode === "nexus"
            ? "data-placeholder-nexus"
            : "data-placeholder-default";
      var placeholder = messageEl.getAttribute(placeholderAttr);
      if (placeholder) messageEl.setAttribute("placeholder", placeholder);
    }

    if (nextListEl) {
      nextListEl.innerHTML = data.next
        .map(function (item) {
          return "<li>" + item + "</li>";
        })
        .join("");
    }

    if (fitTitleEl) fitTitleEl.textContent = data.fitTitle;
    if (fitCopyEl) fitCopyEl.innerHTML = data.fitHtml;

    if (backLinkEl) {
      backLinkEl.href = data.backHref;
      backLinkEl.textContent = data.backLabel;
    }
  }

  selectIfValid(enquiryEl, enquiry);
  selectIfValid(contactPrefEl, contactPref);
  applyEnquiryCopy(enquiryEl ? enquiryEl.value : enquiry);

  if (enquiryEl) {
    enquiryEl.addEventListener("change", function () {
      applyEnquiryCopy(enquiryEl.value);
    });
  }

  if (params.get("thanks") === "1") {
    if (pageEl) pageEl.classList.add("is-success");
    setHidden(thanksEl, false);
    setHidden(errorEl, true);
    setHidden(heroEl, true);
    setHidden(layoutEl, true);
  } else if (params.get("thanks") === "0") {
    setHidden(errorEl, false);
    setHidden(thanksEl, true);
    var reason = params.get("reason");
    var msgEl = document.getElementById("form-error-msg");
    if (msgEl && reason === "send") {
      msgEl.textContent =
        "We couldn't send your message. Please try again later or email us directly.";
    } else if (msgEl && reason === "phone") {
      msgEl.textContent =
        "Please enter a valid phone number, or leave the phone field blank.";
    } else if (msgEl) {
      msgEl.textContent =
        "Please check the required fields (name, email, message) and try again.";
    }
  }

  if (formEl && submitBtn) {
    formEl.addEventListener("submit", function () {
      submitBtn.disabled = true;
      submitBtn.setAttribute("aria-busy", "true");
      if (submitText) submitText.textContent = "Sending…";
      if (submitSpinner) submitSpinner.hidden = false;
      formEl.classList.add("is-sending");
    });
  }
})();
