# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Regression tests for two scheduled jobs that logged an error on every run."""

import unittest
from unittest.mock import MagicMock, patch

from pos_next import install
from pos_next.tasks import cleanup_expired_promotions as cleanup


class TestEnsureBrandingSignature(unittest.TestCase):
	def run_with(self, doc):
		with patch.object(install, "frappe") as mock_frappe:
			mock_frappe.get_single.return_value = doc
			install.ensure_branding_signature(quiet=True)
		return mock_frappe

	def test_unsigned_settings_are_saved(self):
		doc = MagicMock(encrypted_signature=None)
		self.run_with(doc)
		doc.save.assert_called_once_with(ignore_permissions=True)

	def test_signed_settings_are_left_alone(self):
		doc = MagicMock(encrypted_signature="signed")
		self.run_with(doc)
		doc.save.assert_not_called()

	def test_failure_is_logged_and_does_not_stop_migration(self):
		doc = MagicMock(encrypted_signature=None)
		doc.save.side_effect = Exception("save failed")
		self.run_with(doc).log_error.assert_called_once()


class TestDisableExpiredPromotionalSchemes(unittest.TestCase):
	def test_expired_scheme_is_disabled_without_missing_column(self):
		scheme = MagicMock(valid_upto="2026-01-01")
		scheme.name = "Old Offer"
		with (
			patch.object(cleanup, "frappe") as mock_frappe,
			patch.object(cleanup, "nowdate", return_value="2026-12-29"),
		):
			mock_frappe.db.sql.return_value = [scheme]
			result = cleanup.disable_expired_promotional_schemes()

		# Promotional Scheme has separate `selling` and `buying` columns
		self.assertNotIn("selling_or_buying", mock_frappe.db.sql.call_args.args[0])
		mock_frappe.db.set_value.assert_called_once_with(
			"Promotional Scheme", "Old Offer", "disable", 1, update_modified=True
		)
		self.assertEqual(result["disabled_count"], 1)
