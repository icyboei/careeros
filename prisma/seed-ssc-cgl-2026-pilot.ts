import "dotenv/config";
import { recordAdminAuditLog } from "../src/lib/audit";
import {
  buildSscCgl2026AsoCssCriteriaConfig,
  SSC_CGL_2026_SOURCE_META,
} from "../src/lib/eligibility/pilots/ssc-cgl-2026-aso-css";
import { prisma } from "../src/lib/prisma";

async function main() {
  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true, email: true },
  });
  if (!admin) {
    throw new Error(
      "No ADMIN user found. Run `npm run seed:admin` before ingesting the pilot.",
    );
  }

  const category = await prisma.category.findUnique({
    where: { slug: SSC_CGL_2026_SOURCE_META.categorySlug },
  });
  if (!category) {
    throw new Error("Category 'government-exams' not found. Run migrations.");
  }

  const created = await prisma.$transaction(async (tx) => {
    const opp = await tx.opportunity.create({
      data: {
        title: SSC_CGL_2026_SOURCE_META.opportunityTitle,
        organisation: SSC_CGL_2026_SOURCE_META.organisation,
        countryCode: SSC_CGL_2026_SOURCE_META.countryCode,
        categoryId: category.id,
        description:
          "Combined Graduate Level Examination, 2026 for Group 'B' and Group 'C' posts. Pilot scope: Assistant Section Officer (Central Secretariat Service).",
        officialSourceUrl: SSC_CGL_2026_SOURCE_META.sourceUrl,
        applicationOpenDate: SSC_CGL_2026_SOURCE_META.applicationOpenAt,
        applicationDeadline: SSC_CGL_2026_SOURCE_META.applicationCloseAt,
        fee: SSC_CGL_2026_SOURCE_META.fee,
        status: "DRAFT",
        createdByAdminId: admin.id,
      },
    });

    const doc = await tx.sourceDocument.create({
      data: {
        opportunityId: opp.id,
        sourceType: "OFFICIAL_PDF_NOTICE",
        title: "SSC CGL 2026 Official Notice",
        referenceCode: SSC_CGL_2026_SOURCE_META.notificationNumber,
        sourceUrl: SSC_CGL_2026_SOURCE_META.sourceUrl,
      },
    });

    const docVersion = await tx.sourceDocumentVersion.create({
      data: {
        sourceDocumentId: doc.id,
        version: 1,
        publishedAt: SSC_CGL_2026_SOURCE_META.publishedAt,
        retrievedAt: new Date(),
        contentHash: SSC_CGL_2026_SOURCE_META.contentHash,
        archiveRef: SSC_CGL_2026_SOURCE_META.archiveRef,
        verificationStatus: "PENDING_VERIFICATION",
      },
    });

    const ruleSet = await tx.eligibilityRuleSet.create({
      data: {
        opportunityId: opp.id,
        cycleLabel: SSC_CGL_2026_SOURCE_META.cycleLabel,
        scopeCode: SSC_CGL_2026_SOURCE_META.scopeCode,
        scopeName: SSC_CGL_2026_SOURCE_META.scopeName,
        version: 1,
        status: "DRAFT",
        adapterId: SSC_CGL_2026_SOURCE_META.adapterId,
        adapterVersion: SSC_CGL_2026_SOURCE_META.adapterVersion,
        applicationTimezone: SSC_CGL_2026_SOURCE_META.applicationTimezone,
        applicationOpenAt: SSC_CGL_2026_SOURCE_META.applicationOpenAt,
        applicationOpenPrecision:
          SSC_CGL_2026_SOURCE_META.applicationOpenPrecision,
        applicationCloseAt: SSC_CGL_2026_SOURCE_META.applicationCloseAt,
        applicationClosePrecision:
          SSC_CGL_2026_SOURCE_META.applicationClosePrecision,
        effectiveFrom: SSC_CGL_2026_SOURCE_META.publishedAt,
        createdByAdminId: admin.id,
      },
    });

    await tx.ruleSetSource.create({
      data: {
        ruleSetId: ruleSet.id,
        sourceDocumentVersionId: docVersion.id,
        role: "PRIMARY",
        precedenceOrder: 1,
      },
    });

    for (const item of buildSscCgl2026AsoCssCriteriaConfig()) {
      const criterion = await tx.eligibilityCriterion.create({
        data: {
          ruleSetId: ruleSet.id,
          type: item.type,
          label: item.label,
          mandatory: item.mandatory,
          sortOrder: item.sortOrder,
          config: item.config,
        },
      });

      await tx.criterionSourceProvenance.create({
        data: {
          criterionId: criterion.id,
          sourceDocumentVersionId: docVersion.id,
          pageReference: item.provenance.pageReference,
          sectionReference: item.provenance.sectionReference,
          tableReference: item.provenance.tableReference,
          sourceNote: item.provenance.sourceNote,
        },
      });
    }

    await recordAdminAuditLog(tx, {
      adminUserId: admin.id,
      action: "CREATE_RULE_SET_DRAFT",
      entityType: "ELIGIBILITY_RULE_SET",
      entityId: ruleSet.id,
      details: {
        opportunityId: opp.id,
        scopeCode: ruleSet.scopeCode,
        note: "Ingested SSC CGL 2026 ASO_CSS_LEVEL7 pilot in DRAFT / PENDING_VERIFICATION",
      },
    });

    return { opp, ruleSet };
  });

  console.log(
    `Ingested SSC CGL 2026 pilot draft (Opportunity: ${created.opp.id}, RuleSet: ${created.ruleSet.id}). Verify source & approve in /admin/opportunities/${created.opp.id}/rules.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
